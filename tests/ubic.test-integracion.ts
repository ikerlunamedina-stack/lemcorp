// Fase 1.5: ubicaciones, códigos y almacenes móviles, sobre una empresa TEMPORAL (se borra al final).
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const docs = await import(P + "server/documentos.ts");

/** Recorre el flujo completo: borrador → revisión → aprobado → validar. */
async function validarDoc(id: string, empresaId: string) {
  let d = await docs.obtenerDocumento(id, empresaId);
  if (d.estado === "BORRADOR") d = await docs.accionDocumento(id, empresaId, "revision");
  if (d.estado === "EN_REVISION") d = await docs.accionDocumento(id, empresaId, "aprobar");
  return docs.accionDocumento(id, empresaId, "validar");
}
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string) { try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(true, `${m} → "${e.message}"`); } }
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: "ZZ QA UBIC" }); empresaId = emp.id;
  const obra = await inv.crearObra({ empresaId, nombre: "Altas QA" });
  const hub = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Hub Altas QA", tipo: "PRINCIPAL", codigo: "hub-01" });
  ok(hub.codigo === "HUB01", `código normalizado: ${hub.codigo}`);
  const ubs = await db.ubicacion.findMany({ where: { almacenId: hub.id }, orderBy: { codigo: "asc" } });
  ok(ubs.map((u) => u.ruta).join(",") === "HUB01/AVERIADOS,HUB01/BACKLOG,HUB01/STOCK" && ubs.find((u) => u.principal)?.codigo === "STOCK" && ubs.find((u) => u.liquidable)?.codigo === "BACKLOG", "ubicaciones estándar creadas (STOCK principal, BACKLOG liquidable)");
  await falla(() => inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Otro", codigo: "HUB01" }), "código de almacén repetido");
  const auto = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacén Sur" });
  ok(auto.codigo === "ALMACE", `código automático: ${auto.codigo}`);
  const extra = await inv.crearUbicacion({ empresaId, almacenId: hub.id, codigo: "estante a" });
  ok(extra.ruta === "HUB01/ESTANTEA", `ubicación extra: ${extra.ruta}`);
  await falla(() => inv.crearUbicacion({ empresaId, almacenId: hub.id, codigo: "STOCK" }), "ubicación repetida");
  const stockU = ubs.find((u) => u.codigo === "STOCK")!, aver = ubs.find((u) => u.codigo === "AVERIADOS")!;

  const router = await inv.crearProducto({ empresaId, sku: "r1", nombre: "Router", requiereSerie: true });
  const cable = await inv.crearProducto({ empresaId, sku: "c1", nombre: "Cable" });
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: hub.id, items: [{ productoId: cable.id, cantidad: 40 }, { productoId: router.id, cantidad: 2, series: ["x1", "x2"] }] });
  const s1 = await inv.stockPorAlmacen(hub.id);
  ok(s1.every((r) => r.ubicacion === "HUB01/STOCK") && s1.find((r) => r.productoId === cable.id)?.cantidad === 40, "entrada sin ubicación → va a HUB01/STOCK");
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: hub.id, ubicacionDestinoId: aver.id, items: [{ productoId: cable.id, cantidad: 5 }] });
  const s2 = await inv.stockPorAlmacen(hub.id);
  ok(s2.filter((r) => r.productoId === cable.id).length === 2, "mismo producto en 2 ubicaciones = 2 filas de stock");
  ok((await inv.stockPorAlmacen(hub.id, aver.id)).length === 1, "filtro por ubicación");

  // Transferencia dentro del MISMO almacén: AVERIADOS → STOCK
  const d = await docs.crearDocumento({ tipo: "TRANSFERENCIA", documento: "GR-T", empresaId, tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: hub.id, almacenDestinoId: hub.id, ubicacionOrigenId: aver.id, ubicacionDestinoId: stockU.id, items: [{ productoId: cable.id, cantidad: 5 }] });
  await validarDoc(d.id, empresaId);
  const s3 = await inv.stockPorAlmacen(hub.id);
  ok(s3.find((r) => r.productoId === cable.id && r.ubicacionId === stockU.id)?.cantidad === 45 && s3.find((r) => r.productoId === cable.id && r.ubicacionId === aver.id)?.cantidad === 0, "HUB01/AVERIADOS → HUB01/STOCK: 0 y 45");
  await falla(() => docs.crearDocumento({ tipo: "TRANSFERENCIA", documento: "GR-T", empresaId, tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: hub.id, almacenDestinoId: hub.id, items: [] }), "mismo almacén y misma ubicación");
  const ubAuto = await db.ubicacion.findFirstOrThrow({ where: { almacenId: auto.id, principal: true } });
  await falla(() => docs.crearDocumento({ tipo: "TRANSFERENCIA", documento: "GR-T", empresaId, tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: hub.id, almacenDestinoId: auto.id, ubicacionOrigenId: ubAuto.id, items: [] }), "ubicación de otro almacén");

  // Técnico → almacén móvil
  const tec = await inv.crearPersona({ empresaId, nombre: "Jiménez Peña Hernán", documento: "76221346" });
  const movil = await inv.crearAlmacenTecnico({ empresaId, personaId: tec.id, obraId: obra.id });
  const tecDb = await db.persona.findUniqueOrThrow({ where: { id: tec.id } });
  ok(movil.tipo === "CONTRATISTA" && movil.codigo === "JIMENE" && movil.ruc === "76221346" && tecDb.almacenId === movil.id, `almacén móvil: ${movil.nombre} (${movil.codigo}, RUC ${movil.ruc})`);
  await falla(() => inv.crearAlmacenTecnico({ empresaId, personaId: tec.id, obraId: obra.id }), "técnico que ya tiene almacén");
  await inv.crearPersona({ empresaId, nombre: "Jimenez Rojas Ana" });
  await inv.crearPersona({ empresaId, nombre: "Urbina Carhuatocto Erick" });
  const bulk = await inv.crearAlmacenesTecnicos({ empresaId, obraId: obra.id });
  ok(bulk.creados === 2 && bulk.codigos.includes("JIMENE2") && bulk.codigos.includes("URBINA"), `en bloque: ${bulk.codigos.join(", ")}`);

  // Consignación HUB01/STOCK → JIMENE/STOCK con series
  const dc = await docs.crearDocumento({ tipo: "TRANSFERENCIA", documento: "GR-T", empresaId, tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: hub.id, almacenDestinoId: movil.id, items: [{ productoId: router.id, cantidad: 1, series: ["X1"] }, { productoId: cable.id, cantidad: 10 }] });
  await validarDoc(dc.id, empresaId);
  const x1 = await db.equipo.findFirstOrThrow({ where: { empresaId, serie: "X1" }, include: { ubicacion: true } });
  ok(x1.ubicacion?.ruta === "JIMENE/STOCK", `serie X1 ahora en ${x1.ubicacion?.ruta}`);
  const sm = await inv.stockPorAlmacen(movil.id);
  ok(sm.find((r) => r.productoId === cable.id)?.cantidad === 10 && sm.find((r) => r.productoId === router.id)?.equiposConSerie === 1, "almacén móvil: 10 cables y 1 router con serie");
  const dd = await docs.crearDocumento({ tipo: "TRANSFERENCIA", documento: "GR-T", empresaId, tipoOperacion: "DEVOLUCION_CONTRATA", almacenOrigenId: movil.id, almacenDestinoId: hub.id, ubicacionDestinoId: aver.id, items: [{ productoId: router.id, cantidad: 1, series: ["X1"] }] });
  await validarDoc(dd.id, empresaId);
  const x1b = await db.equipo.findFirstOrThrow({ where: { empresaId, serie: "X1" }, include: { ubicacion: true } });
  ok(x1b.ubicacion?.ruta === "HUB01/AVERIADOS", `devolución a averiados: X1 en ${x1b.ubicacion?.ruta}`);
  const dx = await docs.crearDocumento({ tipo: "TRANSFERENCIA", documento: "GR-T", empresaId, tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: hub.id, almacenDestinoId: auto.id, items: [{ productoId: router.id, cantidad: 1, series: ["X1"] }] });
  await falla(() => validarDoc(dx.id, empresaId), "serie en AVERIADOS no sale desde STOCK");
  await inv.actualizarEntidad({ empresaId, tipo: "ubicacion", id: extra.id, activo: false });
  await falla(() => inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: hub.id, ubicacionDestinoId: extra.id, items: [{ productoId: cable.id, cantidad: 1 }] }), "ubicación desactivada");
  await falla(() => inv.actualizarEntidad({ empresaId, tipo: "ubicacion", id: stockU.id, activo: false }), "desactivar la ubicación principal");
} finally {
  if (empresaId) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await db.movimiento.deleteMany({ where: { empresaId } });
    await db.equipo.deleteMany({ where: { empresaId } });
    await db.stock.deleteMany({ where: { almacen: { empresaId } } });
    await db.producto.deleteMany({ where: { empresaId } });
    await db.persona.deleteMany({ where: { empresaId } });
    await db.ubicacion.deleteMany({ where: { empresaId } });
    await db.almacen.deleteMany({ where: { empresaId } });
    await db.obra.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } });
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
