// Ciclo de documentos de transferencia sobre una empresa TEMPORAL (se borra al final).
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
  const emp = await inv.crearEmpresa({ nombre: "ZZ QA DOCS" }); empresaId = emp.id;
  const obra = await inv.crearObra({ empresaId, nombre: "Obra QA" });
  const hub = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Hub QA", tipo: "PRINCIPAL" });
  const con = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Contrata QA", tipo: "CONTRATISTA" });
  const cable = await inv.crearProducto({ empresaId, sku: "c1", nombre: "Cable" });
  const router = await inv.crearProducto({ empresaId, sku: "r1", nombre: "Router", requiereSerie: true });
  const ent = await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: hub.id, items: [{ productoId: cable.id, cantidad: 50 }, { productoId: router.id, cantidad: 3, series: ["a1", "a2", "a3"] }] });
  ok(/^ZZQ\w*\/IN\/00001$/.test(ent.referencia ?? "") && ent.estado === "HECHO", `entrada directa numerada ${ent.referencia}, estado ${ent.estado}`);
  const stock = async (alm: string, prod: string) => (await db.stock.aggregate({ where: { almacenId: alm, productoId: prod }, _sum: { cantidad: true } }))._sum.cantidad ?? 0;

  const base = { tipo: "TRANSFERENCIA" as const, empresaId, tipoOperacion: "CONSIGNACION_ENTREGADA" as const, almacenOrigenId: hub.id, almacenDestinoId: con.id, usuario: "QA", documento: "GR-T" };
  const d1 = await docs.crearDocumento({ ...base, items: [{ productoId: cable.id, cantidad: 10 }] });
  ok(d1.estado === "BORRADOR" && /^ZZQ\w*\/INT\/00001$/.test(d1.referencia ?? ""), `borrador creado ${d1.referencia}`);
  ok((await stock(hub.id, cable.id)) === 50, "borrador NO mueve stock (hub sigue en 50)");
  const d1b = await docs.actualizarDocumento(d1.id, { ...base, documento: "G-1", items: [{ productoId: cable.id, cantidad: 20 }, { productoId: router.id, cantidad: 2, series: ["A1", "a2"] }] });
  ok(d1b.items.length === 2 && d1b.documento === "G-1", "borrador editado (2 productos, guía)");
  await docs.accionDocumento(d1.id, empresaId, "revision");
  await docs.accionDocumento(d1.id, empresaId, "aprobar");
  await falla(() => docs.actualizarDocumento(d1.id, { ...base, items: [] }), "no se edita en APROBADO");
  await docs.accionDocumento(d1.id, empresaId, "borrador");
  const v = await validarDoc(d1.id, empresaId);
  ok(v.estado === "HECHO" && !!v.validadoEn, "validado → HECHO");
  ok((await stock(hub.id, cable.id)) === 30 && (await stock(con.id, cable.id)) === 20, "stock movido: hub 30, contrata 20");
  const a1 = await db.equipo.findFirst({ where: { empresaId, serie: "A1" } });
  ok(a1?.almacenId === con.id, "serie A1 ahora en la contrata");
  await falla(() => validarDoc(d1.id, empresaId), "validar dos veces");
  await falla(() => docs.accionDocumento(d1.id, empresaId, "cancelar"), "cancelar un HECHO");

  const d2 = await docs.crearDocumento({ ...base, items: [{ productoId: cable.id, cantidad: 31 }] });
  ok(/^ZZQ\w*\/INT\/00002$/.test(d2.referencia ?? ""), `numeración correlativa ${d2.referencia}`);
  await falla(() => validarDoc(d2.id, empresaId), "validar sin stock suficiente");
  const d2b = await docs.obtenerDocumento(d2.id, empresaId);
  ok(d2b.estado === "BORRADOR" && (await stock(hub.id, cable.id)) === 30, "sin disponible no pasa a revisión: sigue en BORRADOR y el stock intacto");
  const c = await docs.accionDocumento(d2.id, empresaId, "cancelar");
  ok(c.estado === "CANCELADO", "borrador cancelado");
  await falla(() => validarDoc(d2.id, empresaId), "validar un cancelado");

  const d3 = await docs.crearDocumento({ ...base, items: [{ productoId: router.id, cantidad: 1, series: ["A1"] }] });
  await falla(() => validarDoc(d3.id, empresaId), "serie que ya no está en el origen");
  await falla(() => docs.crearDocumento({ ...base, almacenDestinoId: hub.id, items: [] }), "origen = destino");
  const vacio = await docs.crearDocumento({ ...base, items: [] });
  await falla(() => docs.accionDocumento(vacio.id, empresaId, "revision"), "enviar a revisión sin productos");

  const d4 = await docs.crearDocumento({ ...base, items: [{ productoId: cable.id, cantidad: 30 }] });
  const r = await Promise.allSettled([1, 2].map(() => validarDoc(d4.id, empresaId)));
  ok(r.filter((x) => x.status === "fulfilled").length === 1 && (await stock(hub.id, cable.id)) === 0, `doble validación simultánea: ${r.map((x) => x.status).join("/")}, hub queda ${await stock(hub.id, cable.id)}`);

  const otras = await Promise.all([1, 2, 3].map(() => docs.crearDocumento({ ...base, items: [] })));
  ok(new Set(otras.map((o) => o.referencia)).size === 3, `3 documentos creados a la vez con números distintos (${otras.map((o) => o.referencia).join(", ")})`);
  const lista = await docs.listarDocumentos(empresaId, { tipo: "TRANSFERENCIA" });
  ok(lista.length === 8 && lista.every((d) => d.tipo === "TRANSFERENCIA"), `lista: ${lista.length} documentos de transferencia`);
  await falla(() => docs.obtenerDocumento(ent.id, empresaId, "TRANSFERENCIA"), "una ENTRADA no se abre como transferencia");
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
    await db.almacen.deleteMany({ where: { empresaId } });
    await db.obra.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } });
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
