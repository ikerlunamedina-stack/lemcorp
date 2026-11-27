const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string) { try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(true, `${m} → "${e.message}"`); } }
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: "ZZ Prueba QA" }); empresaId = emp.id;
  await falla(() => inv.crearEmpresa({ nombre: "zz  prueba-qa." }), "empresa duplicada normalizada");
  const obra = await inv.crearObra({ empresaId, nombre: "Altas lima" });
  await falla(() => inv.crearObra({ empresaId, nombre: "ALTAS LIMA." }), "obra 'ALTAS LIMA.' duplicada");
  await falla(() => inv.crearObra({ empresaId, nombre: "Áltas  Lima" }), "obra con tilde duplicada");
  const norte = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacén Norte", tipo: "PRINCIPAL" });
  const sur = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacen Sur" });
  await falla(() => inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "ALMACEN NORTE" }), "almacén duplicado");
  const cable = await inv.crearProducto({ empresaId, sku: "c1", nombre: "Cable RG6" });
  const router = await inv.crearProducto({ empresaId, sku: "r1", nombre: "Router X", requiereSerie: true });
  const tec = await inv.crearPersona({ empresaId, nombre: "Pérez Juan" });
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: norte.id, items: [{ productoId: cable.id, cantidad: 100 }, { productoId: router.id, cantidad: 3, series: ["s1","s2","s3"] }] });
  await falla(() => inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: norte.id, items: [{ productoId: router.id, cantidad: 2, series: ["s4"] }] }), "series ≠ cantidad");
  await inv.registrarMovimiento({ empresaId, tipo: "TRANSFERENCIA", almacenOrigenId: norte.id, almacenDestinoId: sur.id, items: [{ productoId: cable.id, cantidad: 30 }, { productoId: router.id, cantidad: 1, series: ["s2"] }] });
  const sN = await inv.stockPorAlmacen(norte.id), sS = await inv.stockPorAlmacen(sur.id);
  const q = (s: any[], id: string) => s.find((x) => x.productoId === id)?.cantidad;
  ok(q(sN, cable.id) === 70 && q(sS, cable.id) === 30, `transferencia cable: norte ${q(sN, cable.id)}, sur ${q(sS, cable.id)}`);
  ok(q(sN, router.id) === 2 && q(sS, router.id) === 1, `transferencia router: norte ${q(sN, router.id)}, sur ${q(sS, router.id)}`);
  const s2 = await db.equipo.findFirst({ where: { empresaId, serie: "S2" } }); ok(s2?.almacenId === sur.id, "serie S2 movida a Sur");
  await falla(() => inv.registrarMovimiento({ empresaId, tipo: "TRANSFERENCIA", almacenOrigenId: sur.id, almacenDestinoId: norte.id, items: [{ productoId: cable.id, cantidad: 31 }] }), "stock insuficiente");
  await falla(() => inv.registrarMovimiento({ empresaId, tipo: "SALIDA", almacenOrigenId: norte.id, personaId: tec.id, items: [{ productoId: router.id, cantidad: 1, series: ["S2"] }] }), "serie que no está en ese almacén");
  await inv.registrarMovimiento({ empresaId, tipo: "SALIDA", almacenOrigenId: norte.id, personaId: tec.id, items: [{ productoId: router.id, cantidad: 1, series: ["s1"] }] });
  const s1 = await db.equipo.findFirst({ where: { empresaId, serie: "S1" } }); ok(s1?.estado === "DESPACHADO" && s1.personaId === tec.id && !s1.almacenId, "salida: S1 en poder del técnico");
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: sur.id, items: [{ productoId: router.id, cantidad: 1, series: ["s1"] }] });
  const s1b = await db.equipo.findFirst({ where: { empresaId, serie: "S1" } }); ok(s1b?.estado === "DISPONIBLE" && s1b.almacenId === sur.id, "devolución: S1 vuelve a Sur");
  // concurrencia: dos transferencias simultáneas de 40 con 70 disponibles → solo una pasa
  const r = await Promise.allSettled([1, 2].map(() => inv.registrarMovimiento({ empresaId, tipo: "TRANSFERENCIA", almacenOrigenId: norte.id, almacenDestinoId: sur.id, items: [{ productoId: cable.id, cantidad: 40 }] })));
  const fin = await inv.stockPorAlmacen(norte.id);
  ok(r.filter((x) => x.status === "fulfilled").length === 1 && q(fin, cable.id) === 30, `concurrencia: ${r.map((x) => x.status).join("/")}, norte queda ${q(fin, cable.id)}`);
  await inv.actualizarEntidad({ empresaId, tipo: "almacen", id: sur.id, activo: false });
  await falla(() => inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: sur.id, items: [{ productoId: cable.id, cantidad: 1 }] }), "almacén desactivado");
  await falla(() => inv.actualizarEntidad({ empresaId, tipo: "almacen", id: sur.id, nombre: "almacén norte" }), "renombrar a nombre existente");
} finally {
  if (empresaId) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await db.movimiento.deleteMany({ where: { empresaId } });
    await db.equipo.deleteMany({ where: { empresaId } });
    await db.stock.deleteMany({ where: { almacen: { empresaId } } });
    await db.persona.deleteMany({ where: { empresaId } });
    await db.producto.deleteMany({ where: { empresaId } });
    await db.persona.updateMany({ where: { empresaId }, data: { almacenId: null } });
    await db.ubicacion.deleteMany({ where: { empresaId } });
    await db.almacen.deleteMany({ where: { empresaId } });
    await db.obra.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } });
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
