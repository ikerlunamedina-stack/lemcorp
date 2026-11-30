// Reglas del dueño (29/11): recepciones solo a almacenes, salidas solo desde almacenes, sin ajustes,
// estado del equipo según la ubicación (RETIRO / AVERIADOS) y DNI del técnico sin repetirse. Empresa TEMPORAL.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const docs = await import(P + "server/documentos.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string) { try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(true, `${m} → "${e.message}"`); } }
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: "ZZ QA REGLAS" }); empresaId = emp.id;
  const obra = await inv.crearObra({ empresaId, nombre: "Proyecto Reglas" });
  const norte = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacen Norte QR", tipo: "PRINCIPAL", codigo: "NQR" });
  const p = await inv.crearPersona({ empresaId, nombre: "Tecnico Reglas QA", documento: "40.000.001" });
  ok(p.documento === "40000001", "DNI del técnico se guarda limpio (sin puntos)");
  await falla(() => inv.crearPersona({ empresaId, nombre: "Otro Tecnico QA", documento: "40000001" }), "DNI repetido en la empresa");
  await falla(() => inv.crearPersona({ empresaId, nombre: "Tercer Tecnico QA", documento: "123" }), "DNI con pocos dígitos");
  const tec = await inv.crearAlmacenTecnico({ empresaId, personaId: p.id, obraId: obra.id, codigo: "TQR", padreId: norte.id });
  const cable = await inv.crearProducto({ empresaId, sku: "cab", nombre: "Cable" });
  const ont = await inv.crearProducto({ empresaId, sku: "ont", nombre: "ONT", requiereSerie: true });

  // Recepción: solo a un almacén, nunca al stock de un técnico
  await falla(() => docs.crearDocumento({ empresaId, tipo: "ENTRADA", tipoOperacion: "COMPRA", almacenDestinoId: tec.id, items: [{ productoId: cable.id, cantidad: 5 }] }), "recepción directa al stock de un técnico");
  const rec = await docs.crearDocumento({ empresaId, tipo: "ENTRADA", tipoOperacion: "COMPRA", documento: "GR-1", almacenDestinoId: norte.id, items: [{ productoId: cable.id, cantidad: 50 }, { productoId: ont.id, cantidad: 2, series: ["R1", "R2"] }] });
  for (const a of ["revision", "aprobar", "validar"] as const) await docs.accionDocumento(rec.id, empresaId, a);
  ok((await db.equipo.count({ where: { empresaId, estado: "DISPONIBLE", almacenId: norte.id } })) === 2, "recepción a STOCK: equipos disponibles");

  // Salida: solo desde un almacén, nunca desde el stock de un técnico
  const tr = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", documento: "GR-2", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [{ productoId: cable.id, cantidad: 10 }] });
  for (const a of ["revision", "aprobar", "validar"] as const) await docs.accionDocumento(tr.id, empresaId, a);
  await falla(() => docs.crearDocumento({ empresaId, tipo: "SALIDA", tipoOperacion: "BAJA", almacenOrigenId: tec.id, items: [{ productoId: cable.id, cantidad: 1 }] }), "salida desde el stock de un técnico");
  const sal = await docs.crearDocumento({ empresaId, tipo: "SALIDA", tipoOperacion: "BAJA", almacenOrigenId: norte.id, items: [{ productoId: cable.id, cantidad: 1 }] });
  ok(sal.estado === "BORRADOR", "salida desde un almacén sí se crea");

  // Estado del equipo según la ubicación a la que entra
  const ubicN = await db.ubicacion.findMany({ where: { almacenId: norte.id } });
  const stockN = ubicN.find((u) => u.principal)!;
  const aver = ubicN.find((u) => u.codigo === "AVERIADOS")!;
  const retiro = await db.ubicacion.create({ data: { empresaId, almacenId: norte.id, codigo: "RETIRO", ruta: "NQR/RETIRO" } });
  await inv.registrarMovimiento({ empresaId, tipo: "TRANSFERENCIA", almacenOrigenId: norte.id, almacenDestinoId: norte.id, ubicacionOrigenId: stockN.id, ubicacionDestinoId: aver.id, items: [{ productoId: ont.id, cantidad: 1, series: ["R1"] }] });
  ok((await db.equipo.findFirst({ where: { empresaId, serie: "R1" } }))?.estado === "AVERIADO", "a AVERIADOS → equipo averiado");
  await inv.registrarMovimiento({ empresaId, tipo: "TRANSFERENCIA", almacenOrigenId: norte.id, almacenDestinoId: norte.id, ubicacionOrigenId: stockN.id, ubicacionDestinoId: retiro.id, items: [{ productoId: ont.id, cantidad: 1, series: ["R2"] }] });
  ok((await db.equipo.findFirst({ where: { empresaId, serie: "R2" } }))?.estado === "EN_RETIRO", "a RETIRO → equipo por devolver");
  await inv.registrarMovimiento({ empresaId, tipo: "TRANSFERENCIA", almacenOrigenId: norte.id, almacenDestinoId: norte.id, ubicacionOrigenId: aver.id, ubicacionDestinoId: stockN.id, items: [{ productoId: ont.id, cantidad: 1, series: ["R1"] }] });
  ok((await db.equipo.findFirst({ where: { empresaId, serie: "R1" } }))?.estado === "DISPONIBLE", "de vuelta a STOCK → disponible");

  // Ajustes: la API los rechaza (permiso de documentos)
  const { exigirPermisoDocumento } = await import(import.meta.dir + "/../src/app/api/v1/documentos/esquema.ts");
  const admin = { id: "x", nombre: "QA", usuario: "qa", email: null, rol: "ADMIN", empresaId, empresaNombre: "QA", almacenId: null, almacenNombre: null, debeCambiarPassword: false };
  await falla(async () => exigirPermisoDocumento(admin, "AJUSTE", { almacenDestinoId: norte.id }), "ajuste de inventario (ni el administrador)");
} finally {
  if (empresaId) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await db.movimiento.deleteMany({ where: { empresaId } });
    await db.equipo.deleteMany({ where: { empresaId } });
    await db.stock.deleteMany({ where: { almacen: { empresaId } } });
    await db.producto.deleteMany({ where: { empresaId } });
    await db.persona.updateMany({ where: { empresaId }, data: { almacenId: null } });
    await db.persona.deleteMany({ where: { empresaId } });
    await db.ubicacion.deleteMany({ where: { empresaId } });
    await db.almacen.updateMany({ where: { empresaId }, data: { padreId: null } });
    await db.almacen.deleteMany({ where: { empresaId } });
    await db.obra.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } });
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
