// Stock reservado: material comprometido por documentos que aún no se validan.
//   Un documento reserva desde que se ENVÍA A REVISIÓN y mientras está APROBADO (LISTO).
//   Una liquidación (SOT) reserva lo instalado mientras está EN APROBACIÓN (estado LISTA).
//   Deja de reservar al validarse (el físico baja), al cancelarse o al regresar a borrador.
//   Disponible = Físico − Reservado.
// Se calcula siempre a partir de los documentos (no se guarda), así nunca se desincroniza.
import { Prisma, type EstadoMovimiento } from "@prisma/client";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

type Cliente = Prisma.TransactionClient | typeof db;
export const ESTADOS_QUE_RESERVAN: EstadoMovimiento[] = ["EN_REVISION", "LISTO"];

/** Líneas de salida de los documentos y liquidaciones que reservan stock en un almacén (excepto los excluidos). */
async function lineasReservadas(c: Cliente, filtro: { almacenId: string; excluirMovimientoId?: string; excluirOtId?: string; productoId?: string }) {
  const items = await c.movimientoItem.findMany({
    where: {
      ...(filtro.productoId ? { productoId: filtro.productoId } : {}),
      movimiento: {
        almacenOrigenId: filtro.almacenId,
        estado: { in: ESTADOS_QUE_RESERVAN },
        legacyId: null,
        ...(filtro.excluirMovimientoId ? { id: { not: filtro.excluirMovimientoId } } : {}),
      },
    },
    select: {
      productoId: true, cantidad: true, series: true, ubicacionOrigenId: true,
      movimiento: { select: { id: true, ubicacionOrigenId: true } },
    },
  });
  const deOTs = await c.oTMaterial.findMany({
    where: {
      ...(filtro.productoId ? { productoId: filtro.productoId } : {}),
      ot: { almacenId: filtro.almacenId, estado: "LISTA", ...(filtro.excluirOtId ? { id: { not: filtro.excluirOtId } } : {}) },
    },
    select: { productoId: true, cantidad: true, series: true, ot: { select: { id: true, ubicacionId: true } } },
  });
  return [
    ...items.map((i) => ({
      productoId: i.productoId,
      cantidad: i.cantidad,
      series: i.series,
      ubicacionId: i.ubicacionOrigenId ?? i.movimiento.ubicacionOrigenId ?? "",
      movimientoId: i.movimiento.id as string | undefined,
      otId: undefined as string | undefined,
    })),
    ...deOTs.map((m) => ({
      productoId: m.productoId, cantidad: m.cantidad, series: m.series, ubicacionId: m.ot.ubicacionId ?? "",
      movimientoId: undefined as string | undefined, otId: m.ot.id as string | undefined,
    })),
  ];
}

/** Reservado por "ubicacionId|productoId" en un almacén. */
export async function reservasPorUbicacion(c: Cliente, almacenId: string, excluirMovimientoId?: string, excluirOtId?: string) {
  const m = new Map<string, number>();
  for (const l of await lineasReservadas(c, { almacenId, excluirMovimientoId, excluirOtId })) {
    const k = `${l.ubicacionId}|${l.productoId}`;
    m.set(k, (m.get(k) ?? 0) + l.cantidad);
  }
  return m;
}

/** Series comprometidas en otros documentos (no se pueden elegir de nuevo). */
export async function seriesReservadas(c: Cliente, almacenId: string, excluirMovimientoId?: string, excluirOtId?: string) {
  const s = new Set<string>();
  for (const l of await lineasReservadas(c, { almacenId, excluirMovimientoId, excluirOtId })) for (const serie of l.series) s.add(serie);
  return s;
}

/**
 * Comprueba que lo pedido cabe en el DISPONIBLE (físico − reservado por otros documentos)
 * y que ninguna serie esté reservada en otro documento.
 */
export async function exigirDisponible(
  c: Cliente,
  almacenId: string,
  lineas: { ubicacionId: string; productoId: string; cantidad: number; series: string[] }[],
  excluirMovimientoId?: string,
  excluirOtId?: string,
) {
  if (!lineas.length) return;
  const reservadas = await lineasReservadas(c, { almacenId, excluirMovimientoId, excluirOtId });
  const reservado = new Map<string, number>();
  const seriesOcupadas = new Map<string, { movimientoId?: string; otId?: string }>();
  for (const l of reservadas) {
    const k = `${l.ubicacionId}|${l.productoId}`;
    reservado.set(k, (reservado.get(k) ?? 0) + l.cantidad);
    for (const s of l.series) seriesOcupadas.set(s, { movimientoId: l.movimientoId, otId: l.otId });
  }
  const pedido = new Map<string, number>();
  for (const l of lineas) pedido.set(`${l.ubicacionId}|${l.productoId}`, (pedido.get(`${l.ubicacionId}|${l.productoId}`) ?? 0) + l.cantidad);

  const claves = [...pedido.keys()].map((k) => k.split("|"));
  const [stock, productos, ubicaciones] = await Promise.all([
    c.stock.findMany({ where: { OR: claves.map(([ubicacionId, productoId]) => ({ ubicacionId, productoId })) } }),
    c.producto.findMany({ where: { id: { in: claves.map((k) => k[1]) } }, select: { id: true, nombre: true } }),
    c.ubicacion.findMany({ where: { id: { in: claves.map((k) => k[0]) } }, select: { id: true, ruta: true } }),
  ]);
  const fisico = new Map(stock.map((s) => [`${s.ubicacionId}|${s.productoId}`, s.cantidad]));
  const nombre = new Map(productos.map((p) => [p.id, p.nombre]));
  const ruta = new Map(ubicaciones.map((u) => [u.id, u.ruta]));
  for (const [k, n] of pedido) {
    const f = fisico.get(k) ?? 0, r = reservado.get(k) ?? 0, d = f - r;
    if (n > d) {
      const [u, p] = k.split("|");
      throw new ErrorNegocio(
        `Stock disponible insuficiente de ${nombre.get(p) ?? "producto"} en ${ruta.get(u) ?? "la ubicación"}: físico ${f}, reservado ${r}, disponible ${Math.max(0, d)}; solicitado ${n}.`,
        409,
      );
    }
  }
  const ocupada = lineas.flatMap((l) => l.series).find((s) => seriesOcupadas.has(s));
  if (ocupada) {
    const de = seriesOcupadas.get(ocupada)!;
    const nombre = de.otId
      ? `la SOT ${(await c.ordenTrabajo.findUnique({ where: { id: de.otId }, select: { numero: true } }))?.numero ?? ""}`
      : (await c.movimiento.findUnique({ where: { id: de.movimientoId! }, select: { referencia: true } }))?.referencia ?? "otro documento";
    throw new ErrorNegocio(`La serie ${ocupada} ya está reservada en ${nombre}`, 409);
  }
}

/** Documentos que reservan un producto en una ubicación (para el detalle "Reservaciones"). */
export async function detalleReservas(empresaId: string, ubicacionId: string, productoId: string) {
  const u = await db.ubicacion.findUnique({ where: { id: ubicacionId } });
  if (!u || u.empresaId !== empresaId) throw new ErrorNegocio("Ubicación no encontrada", 404);
  const items = await db.movimientoItem.findMany({
    where: {
      productoId,
      movimiento: { empresaId, almacenOrigenId: u.almacenId, estado: { in: ESTADOS_QUE_RESERVAN }, legacyId: null },
    },
    include: {
      movimiento: {
        select: {
          id: true, referencia: true, tipo: true, estado: true, ubicacionOrigenId: true, fechaTraslado: true, createdAt: true, usuario: true,
          obra: { select: { nombre: true } },
          almacenDestino: { select: { nombre: true, persona: { select: { nombre: true } } } },
          socio: { select: { nombre: true } },
        },
      },
    },
    orderBy: { movimiento: { createdAt: "asc" } },
  });
  // Liquidaciones en aprobación que reservan lo instalado
  const deOTs = await db.oTMaterial.findMany({
    where: { productoId, ot: { empresaId, almacenId: u.almacenId, ubicacionId, estado: "LISTA" } },
    include: { ot: { select: { id: true, numero: true, clienteNombre: true, enviadaEn: true, createdAt: true, usuario: true, obra: { select: { nombre: true } } } } },
  });
  const ots = deOTs.map((m) => ({
    movimientoId: m.ot.id,
    referencia: `SOT ${m.ot.numero}`,
    tipo: "OT" as const,
    estado: "LISTA",
    obra: m.ot.obra.nombre,
    destino: m.ot.clienteNombre ? `Cliente: ${m.ot.clienteNombre}` : "Instalación en cliente",
    fecha: m.ot.enviadaEn ?? m.ot.createdAt,
    usuario: m.ot.usuario,
    cantidad: m.cantidad,
  }));
  return [...items
    .filter((i) => (i.ubicacionOrigenId ?? i.movimiento.ubicacionOrigenId) === ubicacionId)
    .map((i) => ({
      movimientoId: i.movimiento.id,
      referencia: i.movimiento.referencia,
      tipo: i.movimiento.tipo as "ENTRADA" | "SALIDA" | "TRANSFERENCIA" | "AJUSTE" | "OT",
      estado: i.movimiento.estado,
      obra: i.movimiento.obra.nombre,
      destino: i.movimiento.almacenDestino?.persona?.nombre ?? i.movimiento.almacenDestino?.nombre ?? i.movimiento.socio?.nombre ?? null,
      fecha: i.movimiento.fechaTraslado ?? i.movimiento.createdAt,
      usuario: i.movimiento.usuario,
      cantidad: i.cantidad,
    })), ...ots];
}

/**
 * En tránsito: lo que va a ENTRAR en un almacén por documentos en revisión o aprobados
 * (ya reservado en su origen, todavía sin validar). Clave "ubicacionId|productoId".
 */
export async function entrantesPorUbicacion(c: Cliente, almacenId: string) {
  const items = await c.movimientoItem.findMany({
    where: { movimiento: { almacenDestinoId: almacenId, estado: { in: ESTADOS_QUE_RESERVAN }, legacyId: null } },
    select: { productoId: true, cantidad: true, ubicacionDestinoId: true, movimiento: { select: { ubicacionDestinoId: true } } },
  });
  const m = new Map<string, number>();
  for (const i of items) {
    const k = `${i.ubicacionDestinoId ?? i.movimiento.ubicacionDestinoId ?? ""}|${i.productoId}`;
    m.set(k, (m.get(k) ?? 0) + i.cantidad);
  }
  return m;
}
