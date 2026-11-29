// Liquidaciones por SOT y catálogo de servicios por proyecto.
//   Logística carga las SOT (masivo) → PENDIENTE: el técnico la rellena desde su celular
//   enviar → LISTA (en aprobación): su material queda reservado; logística revisa contra el acta y corrige si hace falta
//   liquidar → LIQUIDADA: sale lo instalado de su almacén y entra lo retirado (ubicación RETIRO)
//   PENDIENTE / LISTA → CANCELADA · LIQUIDADA → LISTA (reabrir, con movimientos inversos)
// Los movimientos que genera una liquidación solo se corrigen desde la liquidación.
import { limpiarDni } from "@/lib/dni";
import { Prisma, type EstadoOT } from "@prisma/client";
import { db } from "@/lib/db";
import { limpiarNombre, normalizarNombre } from "@/lib/normalizar";
import {
  agruparItems, aplicarStock, conReintentoReferencia, ErrorNegocio, filasItems, normalizarMovimiento, resolverContexto,
  siguienteReferencia,
} from "@/lib/server/inventario";
import { exigirDisponible } from "@/lib/server/reservas";

type Tx = Prisma.TransactionClient;
const vacioANull = (s?: string | null) => (s && s.trim() ? s.trim() : null);
export const NIVEL_MAX_SERVICIO = 4;

// ─────────── Catálogo de servicios (árbol) ───────────

export async function listarServicios(empresaId: string, obraId?: string) {
  return db.servicioOT.findMany({
    where: { empresaId, ...(obraId ? { obraId } : {}) },
    orderBy: [{ nivel: "asc" }, { nombre: "asc" }],
    include: { _count: { select: { ordenes: true, hijos: true } } },
  });
}

export async function crearServicio(input: { empresaId: string; obraId: string; parentId?: string | null; nombre: string }) {
  const nombre = limpiarNombre(input.nombre);
  const nombreNorm = normalizarNombre(nombre);
  if (!nombreNorm) throw new ErrorNegocio("El nombre del servicio no puede estar vacío");
  const obra = await db.obra.findUnique({ where: { id: input.obraId } });
  if (!obra || obra.empresaId !== input.empresaId) throw new ErrorNegocio("Obra no encontrada", 404);
  let nivel = 1;
  const parentId = vacioANull(input.parentId);
  if (parentId) {
    const p = await db.servicioOT.findUnique({ where: { id: parentId } });
    if (!p || p.empresaId !== input.empresaId || p.obraId !== obra.id) throw new ErrorNegocio("El servicio padre no es de esta obra", 404);
    nivel = p.nivel + 1;
    if (nivel > NIVEL_MAX_SERVICIO) throw new ErrorNegocio(`El árbol admite como máximo ${NIVEL_MAX_SERVICIO} niveles`);
  }
  // En Postgres los NULL no chocan en el índice único: el nivel raíz se comprueba aquí.
  const dup = await db.servicioOT.findFirst({ where: { obraId: obra.id, parentId, nombreNorm } });
  if (dup) throw new ErrorNegocio(`Ya existe el servicio «${dup.nombre}» en este nivel`, 409);
  try {
    return await db.servicioOT.create({ data: { empresaId: input.empresaId, obraId: obra.id, parentId, nombre, nombreNorm, nivel } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErrorNegocio("Ya existe ese servicio en este nivel", 409);
    throw e;
  }
}

export async function actualizarServicio(input: { empresaId: string; id: string; nombre?: string; activo?: boolean }) {
  const s = await db.servicioOT.findUnique({ where: { id: input.id } });
  if (!s || s.empresaId !== input.empresaId) throw new ErrorNegocio("Servicio no encontrado", 404);
  const data: Prisma.ServicioOTUpdateInput = {};
  if (input.nombre !== undefined) {
    const nombre = limpiarNombre(input.nombre);
    const nombreNorm = normalizarNombre(nombre);
    if (!nombreNorm) throw new ErrorNegocio("El nombre del servicio no puede estar vacío");
    const dup = await db.servicioOT.findFirst({ where: { obraId: s.obraId, parentId: s.parentId, nombreNorm, id: { not: s.id } } });
    if (dup) throw new ErrorNegocio(`Ya existe el servicio «${dup.nombre}» en este nivel`, 409);
    data.nombre = nombre;
    data.nombreNorm = nombreNorm;
  }
  if (input.activo !== undefined) data.activo = input.activo;
  return db.servicioOT.update({ where: { id: s.id }, data });
}

/** "Nivel 1 › Nivel 2 › Nivel 3" de un servicio. */
async function rutaServicio(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const partes: string[] = [];
  let actual = await db.servicioOT.findUnique({ where: { id } });
  while (actual && partes.length < NIVEL_MAX_SERVICIO + 1) {
    partes.unshift(actual.nombre);
    actual = actual.parentId ? await db.servicioOT.findUnique({ where: { id: actual.parentId } }) : null;
  }
  return partes.join(" › ");
}

// ─────────── Órdenes de trabajo (liquidaciones por SOT) ───────────

export interface MaterialOTInput {
  productoId: string;
  cantidad: number;
  series?: string[];
}

export interface OTInput {
  empresaId: string;
  /** SOT: solo al crear (después no se cambia: es la identidad del acta) */
  numero?: string | null;
  almacenId: string;
  ubicacionId?: string | null;
  servicioId?: string | null;
  clienteNombre?: string | null;
  clienteDocumento?: string | null;
  direccion?: string | null;
  fechaAtencion?: Date | null;
  numeroActa?: string | null;
  confirmacionServicio?: string | null;
  comentarios?: string | null;
  observacionLogistica?: string | null;
  usuario?: string | null;
  /** Lo que el técnico instaló / consumió (sale de su almacén) */
  materiales: MaterialOTInput[];
  /** Lo que el técnico retiró al cliente (entra a su almacén, ubicación RETIRO) */
  retiros?: MaterialOTInput[];
}

const PRODUCTO_SEL = { select: { id: true, sku: true, nombre: true, udm: true, requiereSerie: true, precio: true } } as const;
const INCLUDE_OT = {
  obra: { select: { id: true, nombre: true } },
  almacen: { select: { id: true, nombre: true, codigo: true, tipo: true, padreId: true, persona: { select: { id: true, nombre: true } } } },
  ubicacion: { select: { id: true, ruta: true } },
  servicio: { select: { id: true, nombre: true, nivel: true } },
  movimiento: { select: { id: true, referencia: true, estado: true, validadoEn: true } },
  movimientoRetiro: { select: { id: true, referencia: true, estado: true, validadoEn: true } },
  materiales: { include: { producto: PRODUCTO_SEL } },
  retiros: { include: { producto: PRODUCTO_SEL } },
} as const;

export function normalizarNumeroOT(numero: string) {
  return numero.trim().toUpperCase().replace(/\s+/g, "");
}

const limpiarSeries = (series?: string[]) => (series ?? []).map((s) => s.trim().toUpperCase()).filter(Boolean);

/** Valida almacén, ubicación, servicio, materiales y retiros (el stock se comprueba al enviar y al liquidar). */
async function prepararOT(input: OTInput) {
  const materiales = (input.materiales ?? []).filter((m) => m.productoId);
  const items = agruparItems(materiales.map((m) => ({ productoId: m.productoId, cantidad: m.cantidad, series: m.series })));
  const ctx = await resolverContexto(db, input.empresaId, {
    origenId: input.almacenId,
    ubicacionOrigenId: vacioANull(input.ubicacionId) ?? undefined,
    items,
  });
  const almacen = ctx.origen!;
  const servicioId = vacioANull(input.servicioId);
  if (servicioId) {
    const s = await db.servicioOT.findUnique({ where: { id: servicioId } });
    if (!s || s.empresaId !== input.empresaId) throw new ErrorNegocio("Servicio no encontrado", 404);
    if (s.obraId !== almacen.obraId) throw new ErrorNegocio("El servicio no pertenece al proyecto del almacén elegido");
    if (!s.activo) throw new ErrorNegocio(`El servicio «${s.nombre}» está inactivo`);
  }
  for (const l of items.values()) {
    const p = ctx.productosPorId.get(l.productoId)!;
    if (p.requiereSerie && l.series.length > 0 && l.series.length !== l.cantidad) {
      throw new ErrorNegocio(`${p.nombre}: indica ${l.cantidad} serie(s) (hay ${l.series.length})`);
    }
  }
  // Retiros
  const retiros = (input.retiros ?? []).filter((r) => r.productoId).map((r) => ({ productoId: r.productoId, cantidad: r.cantidad, series: limpiarSeries(r.series) }));
  for (const r of retiros) if (!Number.isInteger(r.cantidad) || r.cantidad <= 0) throw new ErrorNegocio("Las cantidades retiradas deben ser enteros mayores que 0");
  if (retiros.length) {
    const prods = await db.producto.findMany({ where: { id: { in: retiros.map((r) => r.productoId) }, empresaId: input.empresaId } });
    const porId = new Map(prods.map((p) => [p.id, p]));
    for (const r of retiros) {
      const p = porId.get(r.productoId);
      if (!p) throw new ErrorNegocio("Producto retirado no encontrado", 404);
      if (r.series.length && r.series.length !== r.cantidad) throw new ErrorNegocio(`${p.nombre} (retiro): indica ${r.cantidad} serie(s) (hay ${r.series.length})`);
    }
  }
  const todas = [...[...items.values()].flatMap((l) => l.series), ...retiros.flatMap((r) => r.series)];
  if (new Set(todas).size !== todas.length) throw new ErrorNegocio("Hay series repetidas en la liquidación");
  return {
    obraId: almacen.obraId,
    almacenId: almacen.id,
    ubicacionId: ctx.ubicOrigen!.id,
    servicioId,
    filas: [...items.values()].map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, series: l.series })),
    retiros,
  };
}

function datosOT(input: OTInput) {
  return {
    clienteNombre: vacioANull(input.clienteNombre),
    clienteDocumento: vacioANull(input.clienteDocumento),
    direccion: vacioANull(input.direccion),
    fechaAtencion: input.fechaAtencion ?? null,
    numeroActa: vacioANull(input.numeroActa),
    confirmacionServicio: vacioANull(input.confirmacionServicio),
    comentarios: vacioANull(input.comentarios),
    ...(input.observacionLogistica !== undefined ? { observacionLogistica: vacioANull(input.observacionLogistica) } : {}),
  };
}

function esChoqueNumero(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
    && String((e.meta as { target?: unknown })?.target ?? "").includes("numero");
}

/** Crea una liquidación con su SOT (la carga logística; el técnico la rellena después). */
export async function crearOT(input: OTInput) {
  const sot = input.numero ? normalizarNumeroOT(input.numero) : "";
  if (!sot) throw new ErrorNegocio("Indica el número de SOT");
  const p = await prepararOT(input);
  if (await db.ordenTrabajo.findUnique({ where: { empresaId_numero: { empresaId: input.empresaId, numero: sot } } })) {
    throw new ErrorNegocio(`Ya existe la SOT ${sot}`, 409);
  }
  try {
    return await db.ordenTrabajo.create({
      data: {
        empresaId: input.empresaId,
        obraId: p.obraId,
        numero: sot,
        almacenId: p.almacenId,
        ubicacionId: p.ubicacionId,
        servicioId: p.servicioId,
        usuario: vacioANull(input.usuario),
        ...datosOT(input),
        materiales: { create: p.filas },
        retiros: { create: p.retiros },
      },
      include: INCLUDE_OT,
    });
  } catch (e) {
    if (esChoqueNumero(e)) throw new ErrorNegocio(`Ya existe la SOT ${sot}`, 409);
    throw e;
  }
}

export interface FilaCargaSOT {
  sot: string;
  /** DNI del técnico, código de su almacén o su nombre */
  tecnico: string;
  cliente?: string;
  documento?: string;
  direccion?: string;
}

/**
 * Carga masiva de SOT (logística): crea una liquidación PENDIENTE por fila, asignada al técnico.
 * Las filas con error (SOT repetida, técnico desconocido…) se informan y no se crean; las demás sí.
 */
export async function crearOTsMasivo(empresaId: string, filas: FilaCargaSOT[], usuario?: string) {
  const almacenes = await db.almacen.findMany({
    where: { empresaId, activo: true, obra: { activo: true } },
    include: { persona: { select: { nombre: true, nombreNorm: true, documento: true } }, ubicaciones: { where: { principal: true }, select: { id: true } } },
  });
  const porCodigo = new Map(almacenes.filter((a) => a.codigo).map((a) => [a.codigo!.toUpperCase(), a]));
  const porDni = new Map(almacenes.filter((a) => a.persona?.documento).map((a) => [limpiarDni(a.persona!.documento), a]));
  const porNombre = new Map<string, (typeof almacenes)[number]>();
  for (const a of almacenes) {
    if (a.persona) porNombre.set(a.persona.nombreNorm, a);
    porNombre.set(a.nombreNorm, a);
  }
  const existentes = new Set((await db.ordenTrabajo.findMany({ where: { empresaId }, select: { numero: true } })).map((o) => o.numero));
  const vistas = new Set<string>();
  const errores: { fila: number; sot: string; error: string }[] = [];
  const crear: Prisma.OrdenTrabajoCreateManyInput[] = [];
  filas.forEach((f, i) => {
    const fila = i + 1;
    const sot = normalizarNumeroOT(f.sot ?? "");
    if (!sot) return void errores.push({ fila, sot: "", error: "Falta la SOT" });
    if (vistas.has(sot)) return void errores.push({ fila, sot, error: "SOT repetida en la carga" });
    if (existentes.has(sot)) return void errores.push({ fila, sot, error: "La SOT ya existe" });
    const t = (f.tecnico ?? "").trim();
    const alm = porCodigo.get(t.toUpperCase()) ?? porDni.get(limpiarDni(t)) ?? porNombre.get(normalizarNombre(t));
    if (!alm) return void errores.push({ fila, sot, error: /^\d{8}$/.test(limpiarDni(t)) ? `Ningún técnico tiene el DNI ${limpiarDni(t)}` : `Técnico o almacén «${t || "—"}» no encontrado` });
    vistas.add(sot);
    crear.push({
      empresaId, obraId: alm.obraId, numero: sot, almacenId: alm.id, ubicacionId: alm.ubicaciones[0]?.id ?? null,
      clienteNombre: vacioANull(f.cliente), clienteDocumento: vacioANull(f.documento), direccion: vacioANull(f.direccion),
      usuario: vacioANull(usuario),
    });
  });
  if (crear.length) await db.ordenTrabajo.createMany({ data: crear, skipDuplicates: true });
  return { creadas: crear.length, errores };
}

async function exigirOT(id: string, empresaId: string) {
  const ot = await db.ordenTrabajo.findUnique({ where: { id } });
  if (!ot || ot.empresaId !== empresaId) throw new ErrorNegocio("Liquidación no encontrada", 404);
  return ot;
}

export async function obtenerOT(id: string, empresaId: string) {
  await exigirOT(id, empresaId);
  const ot = await db.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: INCLUDE_OT });
  return { ...ot, servicioRuta: await rutaServicio(ot.servicioId) };
}

/** PENDIENTE: la rellena el técnico. LISTA (en aprobación): la corrige logística antes de validar. */
const EDITABLE: EstadoOT[] = ["PENDIENTE", "LISTA"];

/** Edita datos del acta, materiales y retiros. La SOT no cambia. */
export async function actualizarOT(id: string, input: OTInput) {
  const ot = await exigirOT(id, input.empresaId);
  if (!EDITABLE.includes(ot.estado)) throw new ErrorNegocio(ot.estado === "LIQUIDADA" ? "La liquidación ya está validada: reábrela para corregirla" : "La liquidación está cancelada");
  const p = await prepararOT(input);
  return db.$transaction(async (tx) => {
    const r = await tx.ordenTrabajo.updateMany({
      where: { id, estado: { in: EDITABLE } },
      data: { obraId: p.obraId, almacenId: p.almacenId, ubicacionId: p.ubicacionId, servicioId: p.servicioId, ...datosOT(input) },
    });
    if (r.count === 0) throw new ErrorNegocio("La liquidación cambió de estado; recarga la página", 409);
    await tx.oTMaterial.deleteMany({ where: { otId: id } });
    if (p.filas.length) await tx.oTMaterial.createMany({ data: p.filas.map((f) => ({ ...f, otId: id })) });
    await tx.oTRetiro.deleteMany({ where: { otId: id } });
    if (p.retiros.length) await tx.oTRetiro.createMany({ data: p.retiros.map((f) => ({ ...f, otId: id })) });
    return tx.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: INCLUDE_OT });
  });
}

/**
 * enviar:   PENDIENTE → LISTA (en aprobación). El técnico la envía; su material queda RESERVADO.
 * devolver: LISTA → PENDIENTE (logística se la devuelve al técnico; opcional).
 * liquidar: LISTA → LIQUIDADA. Logística valida contra el acta: sale lo instalado, entra lo retirado.
 * cancelar: PENDIENTE / LISTA → CANCELADA.
 * reabrir:  LIQUIDADA → LISTA, con movimientos inversos.
 */
export type AccionOT = "enviar" | "devolver" | "liquidar" | "cancelar" | "reabrir";

const TRANSICIONES_OT: Record<AccionOT, { desde: EstadoOT[]; hacia: EstadoOT }> = {
  enviar: { desde: ["PENDIENTE"], hacia: "LISTA" },
  devolver: { desde: ["LISTA"], hacia: "PENDIENTE" },
  liquidar: { desde: ["LISTA"], hacia: "LIQUIDADA" },
  cancelar: { desde: ["PENDIENTE", "LISTA"], hacia: "CANCELADA" },
  reabrir: { desde: ["LIQUIDADA"], hacia: "LISTA" },
};

/** Requisitos para enviar o validar: fecha de atención y series completas en lo instalado. */
async function exigirCompleta(id: string) {
  const ot = await db.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: { materiales: { include: { producto: true } }, retiros: { include: { producto: true } } } });
  if (!ot.fechaAtencion) throw new ErrorNegocio("Indica la fecha de atención");
  if (!ot.materiales.length && !ot.retiros.length) throw new ErrorNegocio("Añade lo que instalaste o retiraste");
  for (const m of [...ot.materiales, ...ot.retiros]) {
    if (m.producto.requiereSerie && m.series.length !== m.cantidad) throw new ErrorNegocio(`${m.producto.nombre}: faltan series (${m.series.length} de ${m.cantidad})`);
  }
  return ot;
}

export async function accionOT(id: string, empresaId: string, accion: AccionOT, usuario?: string) {
  const ot = await exigirOT(id, empresaId);
  const t = TRANSICIONES_OT[accion];
  if (!t.desde.includes(ot.estado)) {
    const msg = ot.estado === "LIQUIDADA" ? "La liquidación ya está validada."
      : ot.estado === "CANCELADA" ? "La liquidación está cancelada."
      : accion === "liquidar" ? "Primero el técnico debe enviarla a aprobación."
      : `No se puede pasar de ${ot.estado} a ${t.hacia}.`;
    throw new ErrorNegocio(msg, 409);
  }

  if (accion === "enviar") {
    const completa = await exigirCompleta(id);
    // Al enviar, lo instalado queda reservado en el almacén del técnico: debe caber en su disponible
    await exigirDisponible(db, completa.almacenId, completa.materiales.map((m) => ({
      ubicacionId: completa.ubicacionId ?? "", productoId: m.productoId, cantidad: m.cantidad, series: m.series,
    })), undefined, id);
    const r = await db.ordenTrabajo.updateMany({ where: { id, estado: "PENDIENTE" }, data: { estado: "LISTA", enviadaEn: new Date() } });
    if (r.count === 0) throw new ErrorNegocio("La liquidación cambió de estado; recarga la página", 409);
  } else if (accion === "liquidar") {
    await exigirCompleta(id);
    await conReintentoReferencia(() => db.$transaction(async (tx) => liquidarEnTx(tx, id, empresaId, usuario), { timeout: 30_000 }));
  } else if (accion === "reabrir") {
    await conReintentoReferencia(() => db.$transaction(async (tx) => reabrirEnTx(tx, id, empresaId, usuario), { timeout: 30_000 }));
  } else {
    const r = await db.ordenTrabajo.updateMany({ where: { id, estado: { in: t.desde } }, data: { estado: t.hacia } });
    if (r.count === 0) throw new ErrorNegocio("La liquidación cambió de estado; recarga la página", 409);
  }
  return obtenerOT(id, empresaId);
}

/** Ubicación RETIRO del almacén del técnico (se crea la primera vez). */
async function ubicacionRetiro(tx: Tx, almacen: { id: string; empresaId: string; codigo: string | null }) {
  const u = await tx.ubicacion.findFirst({ where: { almacenId: almacen.id, codigo: "RETIRO" } });
  if (u) return u;
  return tx.ubicacion.create({ data: { empresaId: almacen.empresaId, almacenId: almacen.id, codigo: "RETIRO", ruta: `${almacen.codigo ?? "ALM"}/RETIRO` } });
}

/** Valida la liquidación: sale lo instalado (salida) y entra lo retirado (entrada a RETIRO), todo en una transacción. */
async function liquidarEnTx(tx: Tx, id: string, empresaId: string, usuario?: string) {
  const ahora = new Date();
  const r = await tx.ordenTrabajo.updateMany({ where: { id, estado: "LISTA" }, data: { estado: "LIQUIDADA", liquidadaEn: ahora } });
  if (r.count === 0) throw new ErrorNegocio("La liquidación ya fue validada o cambió de estado", 409);
  const ot = await tx.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: { materiales: true, retiros: true, almacen: { include: { persona: true } } } });
  const datos = { empresaId, obraId: ot.obraId, tipoOperacion: "LIQUIDACION_OT" as const, estado: "HECHO" as const, validadoEn: ahora, fecha: ahora, documento: ot.numero, usuario: vacioANull(usuario) };
  const cliente = ot.clienteNombre ? ` — ${ot.clienteNombre}` : "";
  const cambios: { movimientoId?: string; movimientoRetiroId?: string } = {};

  // 1) Lo instalado sale del almacén del técnico
  if (ot.materiales.length) {
    const n = normalizarMovimiento({
      tipo: "SALIDA", almacenOrigenId: ot.almacenId, ubicacionOrigenId: ot.ubicacionId ?? undefined,
      items: ot.materiales.map((m) => ({ productoId: m.productoId, cantidad: m.cantidad, series: m.series })),
    });
    const tecnico = ot.almacen.persona?.activo ? ot.almacen.persona.id : undefined;
    const ctx = await resolverContexto(tx, empresaId, { ...n, personaId: tecnico });
    // Lo que esta misma liquidación reservaba no cuenta: excluir la OT
    await exigirDisponible(tx, ot.almacenId, [...n.items.values()].map((l) => ({ ubicacionId: ctx.ubicOrigen!.id, productoId: l.productoId, cantidad: l.cantidad, series: l.series })), undefined, id);
    await aplicarStock(tx, empresaId, ctx, n.items);
    const mov = await tx.movimiento.create({
      data: {
        ...datos, tipo: "SALIDA", referencia: await siguienteReferencia(tx, empresaId, "SALIDA"),
        almacenOrigenId: ot.almacenId, ubicacionOrigenId: ctx.ubicOrigen!.id, personaId: ctx.persona?.id ?? null,
        observacion: `Liquidación SOT ${ot.numero}${cliente}: instalado`,
        items: { create: filasItems(n.items) },
      },
    });
    cambios.movimientoId = mov.id;
  }

  // 2) Lo retirado al cliente entra al almacén del técnico (ubicación RETIRO)
  if (ot.retiros.length) {
    const ubic = await ubicacionRetiro(tx, ot.almacen);
    const n = normalizarMovimiento({
      tipo: "ENTRADA", almacenDestinoId: ot.almacenId, ubicacionDestinoId: ubic.id,
      items: ot.retiros.map((m) => ({ productoId: m.productoId, cantidad: m.cantidad, series: m.series })),
    });
    const ctx = await resolverContexto(tx, empresaId, n);
    await aplicarStock(tx, empresaId, ctx, n.items);
    const mov = await tx.movimiento.create({
      data: {
        ...datos, tipo: "ENTRADA", referencia: await siguienteReferencia(tx, empresaId, "ENTRADA"),
        almacenDestinoId: ot.almacenId, ubicacionDestinoId: ubic.id,
        observacion: `Liquidación SOT ${ot.numero}${cliente}: retirado al cliente`,
        items: { create: filasItems(n.items) },
      },
    });
    cambios.movimientoRetiroId = mov.id;
  }
  if (cambios.movimientoId || cambios.movimientoRetiroId) await tx.ordenTrabajo.update({ where: { id }, data: cambios });
}

/** Reabre una liquidación validada: devuelve lo instalado y saca lo retirado, y vuelve a "en aprobación". */
async function reabrirEnTx(tx: Tx, id: string, empresaId: string, usuario?: string) {
  const ot = await tx.ordenTrabajo.findUniqueOrThrow({
    where: { id },
    include: { movimiento: { include: { items: true } }, movimientoRetiro: { include: { items: true } } },
  });
  const r = await tx.ordenTrabajo.updateMany({
    where: { id, estado: "LIQUIDADA" },
    data: { estado: "LISTA", liquidadaEn: null, movimientoId: null, movimientoRetiroId: null },
  });
  if (r.count === 0) throw new ErrorNegocio("La liquidación cambió de estado; recarga la página", 409);
  const ahora = new Date();
  const datos = { empresaId, tipoOperacion: "LIQUIDACION_OT" as const, estado: "HECHO" as const, validadoEn: ahora, fecha: ahora, documento: ot.numero, usuario: vacioANull(usuario) };

  const salida = ot.movimiento;
  if (salida && salida.items.length) {
    const n = normalizarMovimiento({
      tipo: "ENTRADA", almacenDestinoId: salida.almacenOrigenId!, ubicacionDestinoId: salida.ubicacionOrigenId ?? undefined,
      items: salida.items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, series: i.series })),
    });
    const ctx = await resolverContexto(tx, empresaId, n);
    await aplicarStock(tx, empresaId, ctx, n.items);
    const ref = await siguienteReferencia(tx, empresaId, "ENTRADA");
    await tx.movimiento.create({
      data: {
        ...datos, obraId: salida.obraId, tipo: "ENTRADA", referencia: ref,
        almacenDestinoId: ctx.destino!.id, ubicacionDestinoId: ctx.ubicDestino!.id,
        observacion: `Reversión de la liquidación de la SOT ${ot.numero} (${salida.referencia ?? "salida"})`,
        items: { create: filasItems(n.items) },
      },
    });
    await tx.movimiento.update({ where: { id: salida.id }, data: { observacion: `${salida.observacion ?? ""} · Revertida por ${ref}`.trim() } });
  }

  const entrada = ot.movimientoRetiro;
  if (entrada && entrada.items.length) {
    const n = normalizarMovimiento({
      tipo: "SALIDA", almacenOrigenId: entrada.almacenDestinoId!, ubicacionOrigenId: entrada.ubicacionDestinoId ?? undefined,
      items: entrada.items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, series: i.series })),
    });
    const ctx = await resolverContexto(tx, empresaId, n);
    await aplicarStock(tx, empresaId, ctx, n.items);
    const ref = await siguienteReferencia(tx, empresaId, "SALIDA");
    await tx.movimiento.create({
      data: {
        ...datos, obraId: entrada.obraId, tipo: "SALIDA", referencia: ref,
        almacenOrigenId: ctx.origen!.id, ubicacionOrigenId: ctx.ubicOrigen!.id,
        observacion: `Reversión del retiro de la SOT ${ot.numero} (${entrada.referencia ?? "entrada"})`,
        items: { create: filasItems(n.items) },
      },
    });
    await tx.movimiento.update({ where: { id: entrada.id }, data: { observacion: `${entrada.observacion ?? ""} · Revertida por ${ref}`.trim() } });
  }
}

export async function listarOTs(empresaId: string, filtro: { estado?: EstadoOT; almacenId?: string; obraId?: string } = {}) {
  const where: Prisma.OrdenTrabajoWhereInput = {
    empresaId,
    ...(filtro.almacenId ? { almacenId: filtro.almacenId } : {}),
    ...(filtro.obraId ? { obraId: filtro.obraId } : {}),
  };
  const [ordenes, porEstado] = await Promise.all([
    db.ordenTrabajo.findMany({
      where: { ...where, ...(filtro.estado ? { estado: filtro.estado } : {}) },
      orderBy: [{ createdAt: "desc" }],
      take: 2000,
      include: {
        obra: { select: { nombre: true } },
        almacen: { select: { nombre: true, codigo: true, persona: { select: { nombre: true } } } },
        servicio: { select: { nombre: true } },
        movimiento: { select: { id: true, referencia: true } },
        _count: { select: { materiales: true, retiros: true } },
      },
    }),
    db.ordenTrabajo.groupBy({ by: ["estado"], where, _count: { _all: true } }),
  ]);
  const contadores: Record<EstadoOT, number> = { PENDIENTE: 0, LISTA: 0, LIQUIDADA: 0, CANCELADA: 0 };
  for (const g of porEstado) contadores[g.estado] = g._count._all;
  return { ordenes, contadores };
}
