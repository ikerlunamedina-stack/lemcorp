// Flujo de aprobación: borrador → revisión (solo lectura) → aprobado → validar. Empresa TEMPORAL.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const docs = await import(P + "server/documentos.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string) { try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(true, `${m} → "${e.message}"`); } }
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: "ZZ QA FLUJO" }); empresaId = emp.id;
  const obra = await inv.crearObra({ empresaId, nombre: "Proyecto Flujo" });
  const norte = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacen Norte QA", tipo: "PRINCIPAL", codigo: "NQA" });
  const p = await inv.crearPersona({ empresaId, nombre: "Tecnico Flujo QA" });
  const tec = await inv.crearAlmacenTecnico({ empresaId, personaId: p.id, obraId: obra.id, codigo: "TFQA", padreId: norte.id });
  ok(tec.padreId === norte.id, "almacén del técnico depende de Almacén Norte");
  const otra = await inv.crearObra({ empresaId, nombre: "Proyecto Otro" });
  const p2 = await inv.crearPersona({ empresaId, nombre: "Tecnico Otro QA" });
  await falla(() => inv.crearAlmacenTecnico({ empresaId, personaId: p2.id, obraId: otra.id, padreId: norte.id }), "zona de otro proyecto");
  await falla(() => inv.asignarZona({ empresaId, almacenId: norte.id, padreId: tec.id }), "una zona no puede depender de un técnico");
  const rj = await inv.crearProducto({ empresaId, sku: "rj", nombre: "RJ45" });
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: norte.id, items: [{ productoId: rj.id, cantidad: 100 }] });
  const st = async (a: string) => (await db.stock.findFirst({ where: { almacenId: a, productoId: rj.id } }))?.cantidad ?? 0;

  const tr = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", documento: "GR-0", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [] });
  ok(tr.estado === "BORRADOR", "guardar sin materiales → borrador");
  await falla(() => docs.accionDocumento(tr.id, empresaId, "revision"), "enviar a revisión sin materiales");
  await docs.actualizarDocumento(tr.id, { empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", documento: "GR-0", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [{ productoId: rj.id, cantidad: 10 }] });
  await falla(() => docs.accionDocumento(tr.id, empresaId, "validar"), "validar desde borrador");
  await falla(() => docs.accionDocumento(tr.id, empresaId, "aprobar"), "aprobar desde borrador");
  await docs.accionDocumento(tr.id, empresaId, "revision");
  await falla(() => docs.actualizarDocumento(tr.id, { empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [{ productoId: rj.id, cantidad: 99 }] }), "modificar en revisión");
  await falla(() => docs.accionDocumento(tr.id, empresaId, "validar"), "validar en revisión (sin aprobar)");
  const ap = await docs.accionDocumento(tr.id, empresaId, "aprobar");
  ok(ap.estado === "LISTO" && (await st(norte.id)) === 100, "aprobado: todavía no mueve stock");
  const v = await docs.accionDocumento(tr.id, empresaId, "validar");
  ok(v.estado === "HECHO" && (await st(norte.id)) === 90 && (await st(tec.id)) === 10, "validado: Norte 100→90, técnico 0→10");
  // Misma zona: Almacén Norte solo entrega a cuadrillas del Norte
  const sur = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacen Sur QA", tipo: "PRINCIPAL", codigo: "SQA" });
  const p3 = await inv.crearPersona({ empresaId, nombre: "Tecnico Sur QA" });
  const tecSur = await inv.crearAlmacenTecnico({ empresaId, personaId: p3.id, obraId: obra.id, codigo: "TSQA", padreId: sur.id });
  await falla(() => docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.id, almacenDestinoId: tecSur.id, items: [] }), "Norte entrega a técnico del Sur");
  await falla(() => docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "DEVOLUCION_CONTRATA", almacenOrigenId: tec.id, almacenDestinoId: sur.id, items: [] }), "técnico del Norte devuelve a Almacén Sur");
  await falla(() => docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "ENTRE_CONTRATAS", almacenOrigenId: tec.id, almacenDestinoId: tecSur.id, items: [] }), "entre técnicos de zonas distintas");
  const dev = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "DEVOLUCION_CONTRATA", almacenOrigenId: tec.id, almacenDestinoId: norte.id, items: [] });
  ok(dev.estado === "BORRADOR", "técnico del Norte devuelve a Almacén Norte");
  const entre = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: norte.id, almacenDestinoId: sur.id, items: [] });
  ok(entre.estado === "BORRADOR", "entre almacenes de zona sí se permite (Norte → Sur)");
  // ── Stock reservado ──
  const { reservasPorUbicacion, detalleReservas } = await import(P + "server/reservas.ts");
  const ubN = (await db.ubicacion.findFirstOrThrow({ where: { almacenId: norte.id, principal: true } })).id;
  const reservado = async () => (await reservasPorUbicacion(db, norte.id)).get(`${ubN}|${rj.id}`) ?? 0;
  // Norte tiene 90 físicos
  const r1 = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [{ productoId: rj.id, cantidad: 30 }] });
  ok((await reservado()) === 0, "borrador no reserva");
  await docs.accionDocumento(r1.id, empresaId, "revision");
  ok((await reservado()) === 30 && (await st(norte.id)) === 90, "en revisión: reservado 30, físico sigue 90");
  const det = await detalleReservas(empresaId, ubN, rj.id);
  ok(det.length === 1 && det[0].referencia === r1.referencia && det[0].cantidad === 30 && det[0].destino === "Tecnico Flujo QA", `detalle de reservas: ${det[0]?.referencia} → ${det[0]?.destino}`);
  const r2 = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [{ productoId: rj.id, cantidad: 70 }] });
  await falla(() => docs.accionDocumento(r2.id, empresaId, "revision"), "enviar 70 cuando el disponible es 60");
  await docs.accionDocumento(r1.id, empresaId, "aprobar");
  ok((await reservado()) === 30, "aprobado sigue reservando");
  await falla(() => docs.accionDocumento(r1.id, empresaId, "validar"), "validar transferencia sin guía de remisión");
  await docs.accionDocumento(r1.id, empresaId, "borrador");
  ok((await reservado()) === 0, "regresar a borrador libera la reserva");
  await docs.actualizarDocumento(r1.id, { empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.id, almacenDestinoId: tec.id, documento: "GR-001", items: [{ productoId: rj.id, cantidad: 30 }] });
  await docs.accionDocumento(r1.id, empresaId, "revision");
  await docs.accionDocumento(r1.id, empresaId, "aprobar");
  await docs.accionDocumento(r1.id, empresaId, "validar");
  ok((await reservado()) === 0 && (await st(norte.id)) === 60 && (await st(tec.id)) === 40, "validado: reserva liberada y físico Norte 90→60, técnico 10→40");
  // Regresar a borrador desde revisión
  const tr2 = await docs.crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.id, almacenDestinoId: tec.id, items: [{ productoId: rj.id, cantidad: 5 }] });
  await docs.accionDocumento(tr2.id, empresaId, "revision");
  const b = await docs.accionDocumento(tr2.id, empresaId, "borrador");
  ok(b.estado === "BORRADOR", "regresar a borrador desde revisión");
} finally {
  if (empresaId) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await db.movimiento.deleteMany({ where: { empresaId } });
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
