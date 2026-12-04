// Documentos de operaciones con ciclo de estados (Recepciones, Transferencias, Salidas, Ajustes):
//   BORRADOR → EN_REVISION → LISTO (aprobado) → HECHO   (validar: aquí se mueve el stock)
//   Solo se edita en BORRADOR; en revisión y aprobado es de solo lectura.
//   EN_REVISION / LISTO → BORRADOR (regresar) · BORRADOR / EN_REVISION / LISTO → CANCELADO
// La validación usa exactamente las mismas reglas que registrarMovimiento
// (stock suficiente por ubicación, series en su sitio, nada negativo).
import type { EstadoMovimiento, MotivoAjuste, TipoMovimiento, TipoOperacion } from "@prisma/client";
import { db } from "@/lib/db";
import {
  agruparItems, aplicarStock, conReintentoReferencia, ErrorNegocio, filasItems, normalizarMovimiento, resolverContexto,
  siguienteReferencia, type ItemMovimientoInput,
} from "@/lib/server/inventario";
import { exigirDisponible } from "@/lib/server/reservas";
import { esPedidoTecnico } from "@/lib/reabastecimiento-meta";

/** Qué tipos de operación admite cada clase de documento. */
export const OPERACIONES_POR_TIPO: Record<TipoMovimiento, TipoOperacion[]> = {
  ENTRADA: ["CONSIGNACION_RECIBIDA", "COMPRA", "REGULARIZACION"],
  TRANSFERENCIA: ["CONSIGNACION_ENTREGADA", "DEVOLUCION_CONTRATA", "ENTRE_ALMACENES", "ENTRE_CONTRATAS"],
  SALIDA: ["DEVOLUCION_CLIENTE", "BAJA"],
  AJUSTE: ["AJUSTE_INVENTARIO"],
};

export interface DocumentoInput {
  empresaId: string;
  tipo: TipoMovimiento;
  tipoOperacion: TipoOperacion;
  almacenOrigenId?: string | null;
  almacenDestinoId?: string | null;
  ubicacionOrigenId?: string | null;
  ubicacionDestinoId?: string | null;
  socioId?: string | null;
  numeroPedido?: string;
  motivoAjuste?: MotivoAjuste | null;
  transportistaId?: string | null;
  placa?: string;
  conductor?: string;
  fechaTraslado?: Date | null;
  documento?: string;
  instrucciones?: string;
  observacion?: string;
  usuario?: string;
  items: ItemMovimientoInput[];
}

const INCLUDE_DETALLE = {
  obra: { select: { id: true, nombre: true } },
  almacenOrigen: { select: { id: true, nombre: true, codigo: true, tipo: true } },
  almacenDestino: { select: { id: true, nombre: true, codigo: true, tipo: true } },
  ubicacionOrigen: { select: { id: true, ruta: true } },
  ubicacionDestino: { select: { id: true, ruta: true } },
  socio: { select: { id: true, nombre: true, ruc: true, categoria: true } },
  transportista: { select: { id: true, nombre: true, ruc: true } },
  ordenTrabajo: { select: { id: true, numero: true } },
  ordenTrabajoRetiro: { select: { id: true, numero: true } },
  items: { include: { producto: { select: { id: true, sku: true, nombre: true, udm: true, requiereSerie: true, precio: true } } } },
} as const;

const vacioANull = (s?: string | null) => (s && s.trim() ? s.trim() : null);

/** Reglas de cabecera según la clase de documento. */
function validarCabecera(input: DocumentoInput) {
  const { tipo } = input;
  if (!OPERACIONES_POR_TIPO[tipo].includes(input.tipoOperacion)) throw new ErrorNegocio("Tipo de operación no válido para este documento");
  const o = vacioANull(input.almacenOrigenId), d = vacioANull(input.almacenDestinoId);
  if (tipo === "ENTRADA" && (!d || o)) throw new ErrorNegocio("Una recepción necesita solo el almacén de destino");
  if (tipo === "SALIDA" && (!o || d)) throw new ErrorNegocio("Una salida necesita solo el almacén de origen");
  if (tipo === "TRANSFERENCIA" && (!o || !d)) throw new ErrorNegocio("Una transferencia necesita origen y destino");
  if (tipo === "AJUSTE" && Boolean(o) === Boolean(d)) throw new ErrorNegocio("Un ajuste afecta a un solo almacén (ingreso o salida)");
  if (tipo === "SALIDA" && input.tipoOperacion === "DEVOLUCION_CLIENTE" && !input.socioId) throw new ErrorNegocio("Elige el cliente al que se devuelve");
}

/** Valida cabecera, socios, almacenes, ubicaciones y productos (sin exigir stock: eso se comprueba al validar). */
async function prepararDatos(input: DocumentoInput) {
  validarCabecera(input);
  const items = agruparItems(input.items);
  const ctx = await resolverContexto(db, input.empresaId, {
    origenId: vacioANull(input.almacenOrigenId) ?? undefined,
    destinoId: vacioANull(input.almacenDestinoId) ?? undefined,
    ubicacionOrigenId: vacioANull(input.ubicacionOrigenId) ?? undefined,
    ubicacionDestinoId: vacioANull(input.ubicacionDestinoId) ?? undefined,
    items,
  });
  exigirMismaZona(input.tipoOperacion, ctx.origen, ctx.destino);
  await exigirAlmacenNoTecnico(input.tipo, ctx.origen, ctx.destino);
  for (const [campo, id] of [["socio", input.socioId], ["transportista", input.transportistaId]] as const) {
    if (!id) continue;
    const s = await db.socio.findUnique({ where: { id } });
    if (!s || s.empresaId !== input.empresaId || !s.activo) throw new ErrorNegocio(`El ${campo} no existe o está inactivo`, 404);
    if (campo === "transportista" && s.categoria !== "TRANSPORTISTA") throw new ErrorNegocio("El socio elegido no es un transportista");
  }
  return { ctx, items };
}

/** ¿Es el almacén de un técnico / cuadrilla? (cuelga de una zona o tiene un técnico asignado) */
async function esAlmacenDeTecnico(a: { id: string; padreId: string | null }) {
  if (a.padreId) return true;
  return !!(await db.persona.findFirst({ where: { almacenId: a.id }, select: { id: true } }));
}

/**
 * Lo que llega del operador entra SOLO por una recepción a un almacén (no al stock de un técnico), y las salidas
 * (devolución al operador, baja) salen SOLO de un almacén. Al técnico el material le llega por transferencia
 * —que él mismo confirma— y lo devuelve al almacén por transferencia antes de cualquier salida.
 */
async function exigirAlmacenNoTecnico(
  tipo: TipoMovimiento,
  origen?: { id: string; padreId: string | null; nombre: string },
  destino?: { id: string; padreId: string | null; nombre: string },
) {
  if (tipo === "ENTRADA" && destino && (await esAlmacenDeTecnico(destino))) {
    throw new ErrorNegocio(`«${destino.nombre}» es el stock de un técnico: la recepción entra a un almacén y luego se le entrega con una transferencia`);
  }
  if (tipo === "SALIDA" && origen && (await esAlmacenDeTecnico(origen))) {
    throw new ErrorNegocio(`«${origen.nombre}» es el stock de un técnico: primero devuelve el material al almacén con una transferencia y haz la salida desde ahí`);
  }
}

/**
 * Entregas y devoluciones entre un almacén de zona y sus técnicos/cuadrillas: deben ser de la misma zona.
 * (Almacén Norte solo entrega a las cuadrillas del Norte; un técnico del Norte devuelve a Almacén Norte.)
 * Los técnicos sin zona asignada no tienen esta restricción.
 */
export function exigirMismaZona(
  op: TipoOperacion,
  origen?: { nombre: string; padreId: string | null; id: string },
  destino?: { nombre: string; padreId: string | null; id: string },
) {
  if (!origen || !destino || op === "ENTRE_ALMACENES") return;
  if (!["CONSIGNACION_ENTREGADA", "DEVOLUCION_CONTRATA", "ENTRE_CONTRATAS"].includes(op)) return;
  const zona = (a: { id: string; padreId: string | null }) => a.padreId ?? a.id;
  if ((origen.padreId || destino.padreId) && zona(origen) !== zona(destino)) {
    throw new ErrorNegocio(`«${destino.nombre}» no pertenece a la zona de «${origen.nombre}»`);
  }
}

function datosCabecera(input: DocumentoInput, ctx: { ubicOrigen?: { id: string }; ubicDestino?: { id: string } }) {
  return {
    tipoOperacion: input.tipoOperacion,
    almacenOrigenId: vacioANull(input.almacenOrigenId),
    almacenDestinoId: vacioANull(input.almacenDestinoId),
    ubicacionOrigenId: ctx.ubicOrigen?.id ?? null,
    ubicacionDestinoId: ctx.ubicDestino?.id ?? null,
    socioId: vacioANull(input.socioId),
    numeroPedido: vacioANull(input.numeroPedido),
    motivoAjuste: input.tipo === "AJUSTE" ? input.motivoAjuste ?? null : null,
    transportistaId: vacioANull(input.transportistaId),
    placa: vacioANull(input.placa),
    conductor: vacioANull(input.conductor),
    fechaTraslado: input.fechaTraslado ?? null,
    documento: vacioANull(input.documento),
    instrucciones: vacioANull(input.instrucciones),
    observacion: vacioANull(input.observacion),
  };
}

export async function crearDocumento(input: DocumentoInput) {
  const { ctx, items } = await prepararDatos(input);
  return conReintentoReferencia(() =>
    db.$transaction(async (tx) =>
      tx.movimiento.create({
        data: {
          empresaId: input.empresaId,
          obraId: (ctx.origen ?? ctx.destino)!.obraId,
          tipo: input.tipo,
          estado: "BORRADOR",
          referencia: await siguienteReferencia(tx, input.empresaId, input.tipo),
          usuario: vacioANull(input.usuario),
          ...datosCabecera(input, ctx),
          items: { create: filasItems(items) },
        },
        include: INCLUDE_DETALLE,
      }),
    ),
  );
}

async function exigirDocumento(id: string, empresaId: string, tipo?: TipoMovimiento) {
  const d = await db.movimiento.findUnique({ where: { id } });
  if (!d || d.empresaId !== empresaId || (tipo && d.tipo !== tipo) || d.legacyId) throw new ErrorNegocio("Documento no encontrado", 404);
  return d;
}

/**
 * Consignación entregada a un técnico con usuario activo: solo ese técnico la confirma (valida) al recibirla.
 * Así el almacén no puede cargarle material a su stock sin su confirmación. Devuelve el técnico o null.
 */
export async function tecnicoQueConfirma(d: { tipoOperacion: string | null; almacenDestinoId: string | null }) {
  if (d.tipoOperacion !== "CONSIGNACION_ENTREGADA" || !d.almacenDestinoId) return null;
  return db.usuario.findFirst({ where: { almacenId: d.almacenDestinoId, rol: "TECNICO", activo: true }, select: { id: true, nombre: true } });
}

export async function obtenerDocumento(id: string, empresaId: string, tipo?: TipoMovimiento) {
  await exigirDocumento(id, empresaId, tipo);
  const doc = await db.movimiento.findUniqueOrThrow({ where: { id }, include: INCLUDE_DETALLE });
  const t = await tecnicoQueConfirma(doc);
  return { ...doc, confirmaTecnico: t?.nombre ?? null };
}

/** Solo se edita en borrador. Reemplaza cabecera y líneas. La clase de documento no cambia. */
export async function actualizarDocumento(id: string, input: DocumentoInput) {
  const doc = await exigirDocumento(id, input.empresaId, input.tipo);
  if (doc.estado !== "BORRADOR") throw new ErrorNegocio("Solo se puede editar un documento en borrador");
  const { ctx, items } = await prepararDatos(input);
  return db.$transaction(async (tx) => {
    const r = await tx.movimiento.updateMany({
      where: { id, estado: "BORRADOR" },
      data: { obraId: (ctx.origen ?? ctx.destino)!.obraId, ...datosCabecera(input, ctx) },
    });
    if (r.count === 0) throw new ErrorNegocio("El documento cambió de estado; recarga la página", 409);
    await tx.movimientoItem.deleteMany({ where: { movimientoId: id } });
    await tx.movimientoItem.createMany({ data: filasItems(items).map((f) => ({ ...f, movimientoId: id })) });
    return tx.movimiento.findUniqueOrThrow({ where: { id }, include: INCLUDE_DETALLE });
  });
}

/** La guía de remisión se puede completar hasta validar (también en revisión y aprobado). */
export async function actualizarGuia(id: string, empresaId: string, documento: string, tipo?: TipoMovimiento) {
  const doc = await exigirDocumento(id, empresaId, tipo);
  const r = await db.movimiento.updateMany({
    where: { id, estado: { in: ["BORRADOR", "EN_REVISION", "LISTO"] } },
    data: { documento: vacioANull(documento) },
  });
  if (r.count === 0) throw new ErrorNegocio(doc.estado === "HECHO" ? "El documento ya está validado" : "El documento está cancelado", 409);
  return obtenerDocumento(id, empresaId);
}

export type AccionDocumento = "revision" | "aprobar" | "borrador" | "validar" | "cancelar";

const TRANSICIONES: Record<AccionDocumento, { desde: EstadoMovimiento[]; hacia: EstadoMovimiento }> = {
  revision: { desde: ["BORRADOR"], hacia: "EN_REVISION" },
  aprobar: { desde: ["EN_REVISION"], hacia: "LISTO" },
  borrador: { desde: ["EN_REVISION", "LISTO"], hacia: "BORRADOR" },
  validar: { desde: ["LISTO"], hacia: "HECHO" },
  cancelar: { desde: ["BORRADOR", "EN_REVISION", "LISTO"], hacia: "CANCELADO" },
};

const PASO_PREVIO: Partial<Record<AccionDocumento, string>> = {
  aprobar: "Primero envía el documento a revisión.",
  validar: "Solo se valida un documento aprobado: envíalo a revisión y apruébalo primero.",
};

/** Requisitos que solo se exigen al validar (como en la referencia: "Falta guía de remisión"). */
function requisitosValidacion(d: { tipo: TipoMovimiento; documento: string | null; motivoAjuste: MotivoAjuste | null }, confirmadoPorTecnico: boolean) {
  // Entrega en mano al técnico que la confirma desde su celular: su confirmación reemplaza a la guía
  if ((d.tipo === "ENTRADA" || d.tipo === "TRANSFERENCIA") && !d.documento && !confirmadoPorTecnico) throw new ErrorNegocio("Falta la guía de remisión. Complétala antes de validar.");
  if (d.tipo === "AJUSTE" && !d.motivoAjuste) throw new ErrorNegocio("Indica el motivo del ajuste antes de validar.");
}

export async function accionDocumento(
  id: string, empresaId: string, accion: AccionDocumento, tipo?: TipoMovimiento, opciones: { confirmadoPorTecnico?: boolean } = {},
) {
  const doc = await exigirDocumento(id, empresaId, tipo);
  const t = TRANSICIONES[accion];
  if (!t.desde.includes(doc.estado)) {
    const msg = doc.tipoOperacion === "LIQUIDACION_OT"
      ? `Este movimiento lo generó la liquidación de la SOT ${doc.documento ?? ""}: se corrige reabriendo esa liquidación.`
      : doc.estado === "HECHO"
      ? "El documento ya está validado: el stock ya se movió. Para corregirlo registra un movimiento inverso o un ajuste."
      : doc.estado === "CANCELADO" ? "El documento está cancelado." : PASO_PREVIO[accion] ?? `No se puede pasar de ${doc.estado} a ${t.hacia}.`;
    throw new ErrorNegocio(msg, 409);
  }

  if (accion !== "validar") {
    if (accion === "revision") {
      const items = await db.movimientoItem.findMany({ where: { movimientoId: id } });
      if (items.length === 0) throw new ErrorNegocio("Añade al menos un producto antes de continuar");
      // Al enviar a revisión el material queda RESERVADO: debe caber en el disponible (físico − reservado por otros)
      if (doc.almacenOrigenId) {
        await exigirDisponible(db, doc.almacenOrigenId, items.map((i) => ({
          ubicacionId: i.ubicacionOrigenId ?? doc.ubicacionOrigenId ?? "", productoId: i.productoId, cantidad: i.cantidad, series: i.series,
        })), id);
      }
    }
    if (accion === "aprobar" && esPedidoTecnico(doc)) {
      // Despachar un pedido del técnico: los equipos con serie deben llevar sus series antes de salir
      const items = await db.movimientoItem.findMany({ where: { movimientoId: id }, include: { producto: { select: { nombre: true, requiereSerie: true } } } });
      const sinSerie = items.find((i) => i.producto.requiereSerie && i.series.length !== i.cantidad);
      if (sinSerie) throw new ErrorNegocio(`Faltan las series de «${sinSerie.producto.nombre}». Regrésalo a borrador, escanea las series y vuelve a enviarlo.`);
    }
    const r = await db.movimiento.updateMany({ where: { id, estado: { in: t.desde } }, data: { estado: t.hacia } });
    if (r.count === 0) throw new ErrorNegocio("El documento cambió de estado; recarga la página", 409);
    return obtenerDocumento(id, empresaId);
  }

  requisitosValidacion(doc, !!opciones.confirmadoPorTecnico);
  // Validar: marcar HECHO (bloqueo optimista) y mover el stock en la MISMA transacción.
  // Si el stock falla, se revierte todo y el documento sigue en su estado anterior.
  await db.$transaction(
    async (tx) => {
      const r = await tx.movimiento.updateMany({
        where: { id, estado: { in: t.desde } },
        data: { estado: "HECHO", validadoEn: new Date(), fecha: new Date() },
      });
      if (r.count === 0) throw new ErrorNegocio("El documento ya fue validado o cambió de estado", 409);
      const d = await tx.movimiento.findUniqueOrThrow({ where: { id }, include: { items: true } });
      const n = normalizarMovimiento({
        tipo: d.tipo,
        almacenOrigenId: d.almacenOrigenId ?? undefined,
        almacenDestinoId: d.almacenDestinoId ?? undefined,
        ubicacionOrigenId: d.ubicacionOrigenId ?? undefined,
        ubicacionDestinoId: d.ubicacionDestinoId ?? undefined,
        items: d.items.map((i) => ({
          productoId: i.productoId, cantidad: i.cantidad, series: i.series,
          ubicacionOrigenId: i.ubicacionOrigenId ?? undefined, ubicacionDestinoId: i.ubicacionDestinoId ?? undefined,
          precioUnitario: i.precioUnitario ?? undefined,
        })),
      });
      const ctx = await resolverContexto(tx, empresaId, n);
      await aplicarStock(tx, empresaId, ctx, n.items);
    },
    { timeout: 30_000 },
  );
  return obtenerDocumento(id, empresaId);
}

/** Documentos de una clase (excluye los movimientos históricos migrados del sistema anterior). */
export async function listarDocumentos(empresaId: string, filtro: { tipo: TipoMovimiento; estado?: EstadoMovimiento; almacenId?: string }) {
  return db.movimiento.findMany({
    where: {
      empresaId,
      tipo: filtro.tipo,
      legacyId: null,
      referencia: { not: null },
      ...(filtro.estado ? { estado: filtro.estado } : {}),
      ...(filtro.almacenId ? { OR: [{ almacenOrigenId: filtro.almacenId }, { almacenDestinoId: filtro.almacenId }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    take: 2000,
    include: {
      obra: { select: { nombre: true } },
      almacenOrigen: { select: { nombre: true } },
      almacenDestino: { select: { nombre: true } },
      ubicacionOrigen: { select: { ruta: true } },
      ubicacionDestino: { select: { ruta: true } },
      socio: { select: { nombre: true } },
      _count: { select: { items: true } },
    },
  });
}
