// Liquidaciones por SOT (flujo con aprobación de logística) sobre una empresa TEMPORAL que se borra al final.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const docs = await import(P + "server/documentos.ts");
const ot = await import(P + "server/ordenes.ts");
const res = await import(P + "server/reservas.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string) { try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(true, `${m} → "${e.message}"`); } }
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: "ZZ QA LIQ" }); empresaId = emp.id;
  const obra = await inv.crearObra({ empresaId, nombre: "Proyecto Liq" });
  const obra2 = await inv.crearObra({ empresaId, nombre: "Proyecto Liq 2" });
  const norte = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Norte Liq", tipo: "PRINCIPAL", codigo: "NLIQ" });
  const tp = await inv.crearPersona({ empresaId, nombre: "Tecnico Liq Uno" });
  const tec = await inv.crearAlmacenTecnico({ empresaId, personaId: tp.id, obraId: obra.id, codigo: "TLIQ", padreId: norte.id });
  const tp2 = await inv.crearPersona({ empresaId, nombre: "Tecnico Liq Dos" });
  const tec2 = await inv.crearAlmacenTecnico({ empresaId, personaId: tp2.id, obraId: obra.id, codigo: "TLIQ2", padreId: norte.id });
  const ubT = Object.fromEntries((await db.ubicacion.findMany({ where: { almacenId: tec.id } })).map((u) => [u.codigo, u]));
  const cable = await inv.crearProducto({ empresaId, sku: "c1", nombre: "Cable", precio: 2 });
  const ont = await inv.crearProducto({ empresaId, sku: "o1", nombre: "ONT", requiereSerie: true, precio: 80 });
  const st = async (u: string, p: string) => (await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: u, productoId: p } } }))?.cantidad ?? 0;
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: tec.id, items: [{ productoId: cable.id, cantidad: 50 }, { productoId: ont.id, cantidad: 3, series: ["ont-1", "ont-2", "ont-3"] }] });

  // ── Servicios (sin cambios) ──
  const s1 = await ot.crearServicio({ empresaId, obraId: obra.id, nombre: "Instalación" });
  const s2 = await ot.crearServicio({ empresaId, obraId: obra.id, parentId: s1.id, nombre: "FTTH" });
  await falla(() => ot.crearServicio({ empresaId, obraId: obra.id, nombre: "instalacion." }), "servicio duplicado (normalizado)");
  const sOtra = await ot.crearServicio({ empresaId, obraId: obra2.id, nombre: "Otra" });

  // ── Carga masiva de SOT (logística) ──
  const carga = await ot.crearOTsMasivo(empresaId, [
    { sot: "sot 1001", tecnico: "TLIQ", cliente: "Cliente A" },
    { sot: "SOT1002", tecnico: "tecnico liq uno", cliente: "Cliente B" },
    { sot: "SOT1003", tecnico: "TLIQ2" },
    { sot: "SOT1002", tecnico: "TLIQ" },
    { sot: "SOT1004", tecnico: "NADIE" },
    { sot: "", tecnico: "TLIQ" },
  ], "logistica");
  ok(carga.creadas === 3 && carga.errores.length === 3, `carga masiva: ${carga.creadas} creadas, ${carga.errores.length} errores (${carga.errores.map((e) => e.error).join(" | ")})`);
  const again = await ot.crearOTsMasivo(empresaId, [{ sot: "SOT1001", tecnico: "TLIQ" }]);
  ok(again.creadas === 0 && again.errores[0].error === "La SOT ya existe", "volver a cargar una SOT existente se rechaza");
  const { ordenes } = await ot.listarOTs(empresaId, { almacenId: tec.id });
  ok(ordenes.length === 2 && ordenes.every((o) => o.estado === "PENDIENTE"), "el técnico ve sus 2 SOT por llenar");
  const o1 = ordenes.find((o) => o.numero === "SOT1001")!;
  await falla(() => ot.crearOT({ empresaId, almacenId: tec.id, numero: "", materiales: [] }), "crear sin SOT");
  await falla(() => ot.crearOT({ empresaId, almacenId: tec.id, numero: "sot1001", materiales: [] }), "SOT duplicada al crear");

  // ── El técnico rellena (instalación con retiro) ──
  const base = { empresaId, almacenId: tec.id, servicioId: s2.id, clienteNombre: "Cliente A" };
  await falla(() => ot.actualizarOT(o1.id, { ...base, servicioId: sOtra.id, materiales: [] }), "servicio de otro proyecto");
  await falla(() => ot.actualizarOT(o1.id, { ...base, materiales: [{ productoId: ont.id, cantidad: 1, series: ["ONT-1"] }], retiros: [{ productoId: ont.id, cantidad: 1, series: ["ont-1"] }] }), "misma serie instalada y retirada");
  await ot.actualizarOT(o1.id, { ...base, numero: "CAMBIADA", materiales: [{ productoId: cable.id, cantidad: 20 }, { productoId: ont.id, cantidad: 1, series: ["ONT-1"] }], retiros: [{ productoId: ont.id, cantidad: 1, series: ["viejo-9"] }] });
  ok((await ot.obtenerOT(o1.id, empresaId)).numero === "SOT1001", "la SOT no se puede cambiar al editar");
  await falla(() => ot.accionOT(o1.id, empresaId, "enviar"), "enviar sin fecha de atención");
  await falla(() => ot.accionOT(o1.id, empresaId, "liquidar"), "validar sin que el técnico la envíe");
  await ot.actualizarOT(o1.id, { ...base, fechaAtencion: new Date(), numeroActa: "ACT-1", materiales: [{ productoId: cable.id, cantidad: 20 }, { productoId: ont.id, cantidad: 1, series: ["ONT-1"] }], retiros: [{ productoId: ont.id, cantidad: 1, series: ["viejo-9"] }] });
  const env = await ot.accionOT(o1.id, empresaId, "enviar");
  ok(env.estado === "LISTA" && !!env.enviadaEn, "enviada a aprobación");
  const reservado = (await res.reservasPorUbicacion(db, tec.id)).get(`${ubT.STOCK.id}|${cable.id}`) ?? 0;
  ok(reservado === 20 && (await st(ubT.STOCK.id, cable.id)) === 50, "en aprobación: 20 de cable reservados, físico sigue 50");
  const det = await res.detalleReservas(empresaId, ubT.STOCK.id, cable.id);
  ok(det.some((d) => d.referencia === "SOT SOT1001" && d.tipo === "OT"), "Reservaciones muestra la SOT");

  // Otra liquidación no puede usar lo reservado
  const o2 = ordenes.find((o) => o.numero === "SOT1002")!;
  await ot.actualizarOT(o2.id, { ...base, clienteNombre: "Cliente B", fechaAtencion: new Date(), materiales: [{ productoId: cable.id, cantidad: 40 }, { productoId: ont.id, cantidad: 1, series: ["ONT-1"] }] });
  await falla(() => ot.accionOT(o2.id, empresaId, "enviar"), "enviar más cable del disponible (50 físico, 20 reservado)");
  await ot.actualizarOT(o2.id, { ...base, clienteNombre: "Cliente B", fechaAtencion: new Date(), materiales: [{ productoId: cable.id, cantidad: 10 }, { productoId: ont.id, cantidad: 1, series: ["ONT-1"] }] });
  await falla(() => ot.accionOT(o2.id, empresaId, "enviar"), "serie ya reservada en otra SOT");

  // ── Logística corrige y valida ──
  await ot.actualizarOT(o1.id, { ...base, fechaAtencion: new Date(), numeroActa: "ACT-1", observacionLogistica: "Según acta eran 15 m", materiales: [{ productoId: cable.id, cantidad: 15 }, { productoId: ont.id, cantidad: 1, series: ["ONT-1"] }], retiros: [{ productoId: ont.id, cantidad: 1, series: ["viejo-9"] }] });
  ok((await ot.obtenerOT(o1.id, empresaId)).estado === "LISTA", "logística corrige sin sacarla de aprobación");
  const liq = await ot.accionOT(o1.id, empresaId, "liquidar", "logistica");
  ok(liq.estado === "LIQUIDADA" && !!liq.movimiento?.referencia && !!liq.movimientoRetiro?.referencia, `validada: salida ${liq.movimiento?.referencia}, entrada de retiro ${liq.movimientoRetiro?.referencia}`);
  ok((await st(ubT.STOCK.id, cable.id)) === 35 && (await st(ubT.STOCK.id, ont.id)) === 2, "instalado: cable 50→35, ONT 3→2");
  const ubRet = await db.ubicacion.findFirstOrThrow({ where: { almacenId: tec.id, codigo: "RETIRO" } });
  const viejo = await db.equipo.findFirstOrThrow({ where: { empresaId, serie: "VIEJO-9" } });
  ok(viejo.almacenId === tec.id && viejo.ubicacionId === ubRet.id && (await st(ubRet.id, ont.id)) === 1, `retirado: VIEJO-9 en ${ubRet.ruta}`);
  ok(((await res.reservasPorUbicacion(db, tec.id)).get(`${ubT.STOCK.id}|${cable.id}`) ?? 0) === 0, "al validar se libera la reserva");
  await falla(() => ot.actualizarOT(o1.id, { ...base, materiales: [] }), "editar una liquidación validada");
  await falla(() => docs.accionDocumento(liq.movimiento!.id, empresaId, "cancelar"), "cancelar la salida de liquidación desde documentos");

  // ── Devolver al técnico y cancelar ──
  const o3 = ordenes.find((o) => o.numero === "SOT1002")!;
  await ot.actualizarOT(o3.id, { ...base, clienteNombre: "Cliente B", fechaAtencion: new Date(), materiales: [{ productoId: cable.id, cantidad: 5 }] });
  await ot.accionOT(o3.id, empresaId, "enviar");
  const dev = await ot.accionOT(o3.id, empresaId, "devolver");
  ok(dev.estado === "PENDIENTE", "logística puede devolverla al técnico");
  await ot.accionOT(o3.id, empresaId, "cancelar");
  await falla(() => ot.accionOT(o3.id, empresaId, "enviar"), "enviar una cancelada");

  // ── Reabrir ──
  const re = await ot.accionOT(o1.id, empresaId, "reabrir", "logistica");
  ok(re.estado === "LISTA" && !re.movimiento && !re.movimientoRetiro, "reabierta → en aprobación");
  const viejo2 = await db.equipo.findFirstOrThrow({ where: { empresaId, serie: "VIEJO-9" } });
  ok((await st(ubT.STOCK.id, cable.id)) === 50 && (await st(ubT.STOCK.id, ont.id)) === 3 && (await st(ubRet.id, ont.id)) === 0 && !viejo2.almacenId,
    "reabrir revierte: cable 50, ONT 3, RETIRO vacío");
  const re2 = await ot.accionOT(o1.id, empresaId, "liquidar");
  ok(re2.estado === "LIQUIDADA" && (await st(ubT.STOCK.id, cable.id)) === 35, "re-validada");

  const { contadores } = await ot.listarOTs(empresaId);
  ok(contadores.LIQUIDADA === 1 && contadores.PENDIENTE === 1 && contadores.CANCELADA === 1, `contadores ${JSON.stringify(contadores)}`);
} finally {
  if (empresaId) {
    await db.oTRetiro.deleteMany({ where: { ot: { empresaId } } });
    await db.oTMaterial.deleteMany({ where: { ot: { empresaId } } });
    await db.ordenTrabajo.deleteMany({ where: { empresaId } });
    await db.servicioOT.updateMany({ where: { empresaId }, data: { parentId: null } });
    await db.servicioOT.deleteMany({ where: { empresaId } });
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
