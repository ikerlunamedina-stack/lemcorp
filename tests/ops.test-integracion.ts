// Operaciones completas (recepciones, salidas, ajustes, ubicación por línea, socios, estados)
// sobre una empresa TEMPORAL que se borra al final.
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
const socios = await import(P + "server/socios.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string) { try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(true, `${m} → "${e.message}"`); } }
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: "ZZ QA OPS" }); empresaId = emp.id;
  const obra = await inv.crearObra({ empresaId, nombre: "Obra Ops" });
  const hub = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Hub Ops", tipo: "PRINCIPAL", codigo: "HUBX" });
  const con = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Contrata Ops", tipo: "CONTRATISTA", codigo: "CONX" });
  const ub = Object.fromEntries((await db.ubicacion.findMany({ where: { almacenId: hub.id } })).map((u) => [u.codigo, u]));
  const ubC = Object.fromEntries((await db.ubicacion.findMany({ where: { almacenId: con.id } })).map((u) => [u.codigo, u]));
  const cable = await inv.crearProducto({ empresaId, sku: "c1", nombre: "Cable", precio: 2 });
  const router = await inv.crearProducto({ empresaId, sku: "r1", nombre: "Router", requiereSerie: true, precio: 60 });
  const stock = async (u: string, p: string) => (await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: u, productoId: p } } }))?.cantidad ?? 0;

  // Socios
  const claro = await socios.crearSocio(empresaId, { nombre: "Operador QA", ruc: "20100000001", categoria: "CLIENTE" });
  const trans = await socios.crearSocio(empresaId, { nombre: "Transportes QA", ruc: "20100000002", categoria: "TRANSPORTISTA" });
  await falla(() => socios.crearSocio(empresaId, { nombre: "operador  qa.", categoria: "PROVEEDOR" }), "socio duplicado (normalizado)");
  await falla(() => socios.crearSocio(empresaId, { nombre: "Malo", ruc: "123", categoria: "PROVEEDOR" }), "RUC inválido");

  // ── Recepción ──
  const rec = await docs.crearDocumento({
    empresaId, tipo: "ENTRADA", tipoOperacion: "CONSIGNACION_RECIBIDA", almacenDestinoId: hub.id, socioId: claro.id, numeroPedido: "OC-1",
    items: [
      { productoId: cable.id, cantidad: 100, precioUnitario: 1.5 },
      { productoId: cable.id, cantidad: 10, ubicacionDestinoId: ub.AVERIADOS.id },
      { productoId: router.id, cantidad: 2, series: ["r-1", "r-2"] },
    ],
  });
  ok(/^ZZQ\w*\/IN\/00001$/.test(rec.referencia ?? "") && rec.items.length === 3 && rec.socio?.nombre === "Operador QA", `recepción borrador ${rec.referencia} con 3 líneas y cliente`);
  await falla(() => docs.crearDocumento({ empresaId, tipo: "ENTRADA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenDestinoId: hub.id, items: [] }), "tipo de operación de otra clase");
  await falla(() => docs.crearDocumento({ empresaId, tipo: "ENTRADA", tipoOperacion: "COMPRA", almacenDestinoId: hub.id, socioId: trans.id, transportistaId: claro.id, items: [] }), "transportista que no es transportista");
  await docs.accionDocumento(rec.id, empresaId, "revision");
  ok((await docs.obtenerDocumento(rec.id, empresaId)).estado === "EN_REVISION", "enviada a revisión");
  await docs.accionDocumento(rec.id, empresaId, "aprobar");
  await falla(() => validarDoc(rec.id, empresaId), "validar recepción sin guía");
  await docs.accionDocumento(rec.id, empresaId, "borrador");
  await docs.actualizarDocumento(rec.id, {
    empresaId, tipo: "ENTRADA", tipoOperacion: "CONSIGNACION_RECIBIDA", almacenDestinoId: hub.id, socioId: claro.id, documento: "T001-55",
    transportistaId: trans.id, placa: "ABC-123", conductor: "Conductor QA",
    items: [
      { productoId: cable.id, cantidad: 100, precioUnitario: 1.5 },
      { productoId: cable.id, cantidad: 10, ubicacionDestinoId: ub.AVERIADOS.id },
      { productoId: router.id, cantidad: 2, series: ["r-1", "r-2"] },
    ],
  });
  const recOk = await validarDoc(rec.id, empresaId);
  ok(recOk.estado === "HECHO" && recOk.transportista?.nombre === "Transportes QA" && recOk.placa === "ABC-123", "recepción validada con datos de transporte");
  ok((await stock(ub.STOCK.id, cable.id)) === 100 && (await stock(ub.AVERIADOS.id, cable.id)) === 10, "stock por línea: 100 en STOCK y 10 en AVERIADOS");
  const r1 = await db.equipo.findFirstOrThrow({ where: { empresaId, serie: "R-1" }, include: { ubicacion: true } });
  ok(r1.ubicacion?.ruta === "HUBX/STOCK", `series nuevas creadas en ${r1.ubicacion?.ruta}`);
  const rec2 = await docs.crearDocumento({ empresaId, tipo: "ENTRADA", tipoOperacion: "COMPRA", almacenDestinoId: hub.id, documento: "G-2", items: [{ productoId: router.id, cantidad: 1, series: ["R-1"] }] });
  await falla(() => validarDoc(rec2.id, empresaId), "recibir una serie que ya está en un almacén");

  // ── Transferencia con ubicación por línea ──
  const tr = await docs.crearDocumento({
    empresaId, tipo: "TRANSFERENCIA", documento: "GR-T", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: hub.id, almacenDestinoId: con.id,
    items: [{ productoId: cable.id, cantidad: 30 }, { productoId: cable.id, cantidad: 4, ubicacionOrigenId: ub.AVERIADOS.id, ubicacionDestinoId: ubC.AVERIADOS.id }],
  });
  await validarDoc(tr.id, empresaId);
  ok((await stock(ub.STOCK.id, cable.id)) === 70 && (await stock(ub.AVERIADOS.id, cable.id)) === 6 && (await stock(ubC.STOCK.id, cable.id)) === 30 && (await stock(ubC.AVERIADOS.id, cable.id)) === 4,
    "transferencia por línea: STOCK→STOCK 30 y AVERIADOS→AVERIADOS 4");
  await falla(() => docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", documento: "GR-T", tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: hub.id, almacenDestinoId: con.id, items: [{ productoId: cable.id, cantidad: 1, ubicacionOrigenId: ubC.STOCK.id }] }), "ubicación de línea de otro almacén");

  // ── Salidas ──
  await falla(() => docs.crearDocumento({ empresaId, tipo: "SALIDA", tipoOperacion: "DEVOLUCION_CLIENTE", almacenOrigenId: hub.id, items: [] }), "devolución a cliente sin cliente");
  const sal = await docs.crearDocumento({ empresaId, tipo: "SALIDA", tipoOperacion: "DEVOLUCION_CLIENTE", almacenOrigenId: hub.id, socioId: claro.id, items: [{ productoId: router.id, cantidad: 1, series: ["R-2"] }, { productoId: cable.id, cantidad: 20 }] });
  await validarDoc(sal.id, empresaId);
  const r2 = await db.equipo.findFirstOrThrow({ where: { empresaId, serie: "R-2" } });
  ok(r2.estado === "DESPACHADO" && !r2.almacenId && (await stock(ub.STOCK.id, cable.id)) === 50, "devolución a cliente: serie fuera de stock y cable 70→50");
  const baja = await docs.crearDocumento({ empresaId, tipo: "SALIDA", tipoOperacion: "BAJA", almacenOrigenId: hub.id, ubicacionOrigenId: ub.AVERIADOS.id, items: [{ productoId: cable.id, cantidad: 7 }] });
  await falla(() => validarDoc(baja.id, empresaId), "baja con más de lo que hay en AVERIADOS");

  // ── Ajustes ──
  const adjMas = await docs.crearDocumento({ empresaId, tipo: "AJUSTE", tipoOperacion: "AJUSTE_INVENTARIO", almacenDestinoId: hub.id, items: [{ productoId: cable.id, cantidad: 3 }] });
  await falla(() => validarDoc(adjMas.id, empresaId), "ajuste sin motivo");
  await docs.accionDocumento(adjMas.id, empresaId, "borrador");
  await docs.actualizarDocumento(adjMas.id, { empresaId, tipo: "AJUSTE", tipoOperacion: "AJUSTE_INVENTARIO", almacenDestinoId: hub.id, motivoAjuste: "DIFERENCIA_INVENTARIO", items: [{ productoId: cable.id, cantidad: 3 }] });
  await validarDoc(adjMas.id, empresaId);
  const adjMenos = await docs.crearDocumento({ empresaId, tipo: "AJUSTE", tipoOperacion: "AJUSTE_INVENTARIO", almacenOrigenId: hub.id, motivoAjuste: "MERMA", items: [{ productoId: cable.id, cantidad: 13 }] });
  await validarDoc(adjMenos.id, empresaId);
  ok((await stock(ub.STOCK.id, cable.id)) === 40, "ajustes: +3 (diferencia) y −13 (merma) → STOCK 40");
  ok(/^ZZQ\w*\/ADJ\/00001$/.test(adjMas.referencia ?? "") && /^ZZQ\w*\/ADJ\/00002$/.test(adjMenos.referencia ?? ""), `numeración de ajustes ${adjMas.referencia}, ${adjMenos.referencia}`);
  await falla(() => docs.crearDocumento({ empresaId, tipo: "AJUSTE", tipoOperacion: "AJUSTE_INVENTARIO", almacenOrigenId: hub.id, almacenDestinoId: con.id, items: [] }), "ajuste con dos almacenes");

  // Listas por clase
  const n = async (t: "ENTRADA" | "TRANSFERENCIA" | "SALIDA" | "AJUSTE") => (await docs.listarDocumentos(empresaId, { tipo: t })).length;
  ok((await n("ENTRADA")) === 2 && (await n("TRANSFERENCIA")) === 1 && (await n("SALIDA")) === 2 && (await n("AJUSTE")) === 2, "listas separadas por clase (2 rec, 1 trf, 2 sal, 2 aj)");
  await falla(() => docs.obtenerDocumento(rec.id, empresaId, "SALIDA"), "abrir una recepción como salida");
} finally {
  if (empresaId) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await db.movimiento.deleteMany({ where: { empresaId } });
    await db.equipo.deleteMany({ where: { empresaId } });
    await db.stock.deleteMany({ where: { almacen: { empresaId } } });
    await db.producto.deleteMany({ where: { empresaId } });
    await db.socio.deleteMany({ where: { empresaId } });
    await db.persona.deleteMany({ where: { empresaId } });
    await db.ubicacion.deleteMany({ where: { empresaId } });
    await db.almacen.deleteMany({ where: { empresaId } });
    await db.obra.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } });
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
