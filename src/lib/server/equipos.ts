// Equipos con serie (routers, ONT, decodificadores, antenas…): lista con filtros e historial de cada serie.
// El historial se arma con los documentos que movieron esa serie (MovimientoItem.series) y las SOT
// donde se registró (instalada o retirada). No guarda nada nuevo: solo lee.
import type { EstadoEquipoDb, Prisma, TipoMovimiento } from "@prisma/client";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

const TOPE_LISTA = 1000;

export async function listarEquipos(empresaId: string, f: { q?: string; estado?: EstadoEquipoDb; almacenId?: string; productoId?: string }) {
  const q = f.q?.trim();
  const base: Prisma.EquipoWhereInput = {
    empresaId,
    ...(f.almacenId ? { almacenId: f.almacenId } : {}),
    ...(f.productoId ? { productoId: f.productoId } : {}),
    ...(q
      ? {
          OR: [
            { serie: { contains: q, mode: "insensitive" } },
            { mac: { contains: q, mode: "insensitive" } },
            { cmMac: { contains: q, mode: "insensitive" } },
            { mtaMac: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const where: Prisma.EquipoWhereInput = { ...base, ...(f.estado ? { estado: f.estado } : {}) };

  const [equipos, total, porEstado, porAlmacen, porProducto] = await Promise.all([
    db.equipo.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: TOPE_LISTA,
      select: {
        id: true, serie: true, mac: true, cmMac: true, mtaMac: true, modelo: true, estado: true, updatedAt: true,
        producto: { select: { id: true, sku: true, nombre: true } },
        almacen: { select: { id: true, nombre: true, padreId: true } },
        ubicacion: { select: { ruta: true } },
        persona: { select: { nombre: true } },
      },
    }),
    db.equipo.count({ where }),
    // Conteo por estado con los demás filtros aplicados (para las pestañas)
    db.equipo.groupBy({ by: ["estado"], where: base, _count: { _all: true } }),
    // Opciones de los filtros: solo almacenes y productos que tienen equipos
    db.equipo.groupBy({ by: ["almacenId"], where: { empresaId, almacenId: { not: null } }, _count: { _all: true } }),
    db.equipo.groupBy({ by: ["productoId"], where: { empresaId, productoId: { not: null } }, _count: { _all: true } }),
  ]);

  const [almacenes, productos] = await Promise.all([
    db.almacen.findMany({ where: { id: { in: porAlmacen.map((x) => x.almacenId!) } }, select: { id: true, nombre: true }, orderBy: { nombre: "asc" } }),
    db.producto.findMany({ where: { id: { in: porProducto.map((x) => x.productoId!) } }, select: { id: true, nombre: true, sku: true }, orderBy: { nombre: "asc" } }),
  ]);

  return {
    equipos,
    total,
    tope: TOPE_LISTA,
    conteo: Object.fromEntries(porEstado.map((x) => [x.estado, x._count._all])) as Partial<Record<EstadoEquipoDb, number>>,
    opciones: { almacenes, productos },
  };
}

const RUTA_CLASE: Record<TipoMovimiento, string> = { ENTRADA: "recepciones", TRANSFERENCIA: "transferencias", SALIDA: "salidas", AJUSTE: "ajustes" };

export interface EventoEquipo {
  fecha: string;
  titulo: string;
  detalle: string | null;
  referencia: string | null;
  href: string | null;
  /** HECHO = ya pasó; los demás = documento o SOT todavía pendiente */
  estado: string;
  pendiente: boolean;
  antiguo: boolean;
}

type Mov = {
  id: string; tipo: TipoMovimiento; tipoOperacion: string | null; estado: string; referencia: string | null;
  fecha: Date; validadoEn: Date | null; createdAt: Date; documento: string | null; usuario: string | null; legacyId: string | null;
  almacenOrigen: { nombre: string } | null; almacenDestino: { nombre: string } | null; socio: { nombre: string } | null;
  ordenTrabajo: { id: string; numero: string; clienteNombre: string | null; direccion: string | null } | null;
  ordenTrabajoRetiro: { id: string; numero: string; clienteNombre: string | null; direccion: string | null } | null;
};

/** Frase sencilla de lo que pasó con el equipo en ese documento. */
function describir(m: Mov): { titulo: string; detalle: string | null } {
  const o = m.almacenOrigen?.nombre, d = m.almacenDestino?.nombre;
  const guia = m.documento && m.tipoOperacion !== "LIQUIDACION_OT" ? `Guía ${m.documento}` : null;
  const cliente = (ot: Mov["ordenTrabajo"]) => [ot?.clienteNombre, ot?.direccion].filter(Boolean).join(" · ") || null;
  switch (m.tipoOperacion) {
    case "LIQUIDACION_OT":
      if (m.ordenTrabajoRetiro || m.tipo === "ENTRADA") {
        return { titulo: `Retirado al cliente · SOT ${m.ordenTrabajoRetiro?.numero ?? m.documento ?? ""}`.trim(), detalle: [cliente(m.ordenTrabajoRetiro), d && `Entró a ${d}`].filter(Boolean).join(" — ") || null };
      }
      return { titulo: `Instalado al cliente · SOT ${m.ordenTrabajo?.numero ?? m.documento ?? ""}`.trim(), detalle: [cliente(m.ordenTrabajo), o && `Salió de ${o}`].filter(Boolean).join(" — ") || null };
    case "CONSIGNACION_RECIBIDA":
    case "COMPRA":
    case "REGULARIZACION":
      return { titulo: `Recibido en ${d ?? "almacén"}`, detalle: [m.socio?.nombre && `De ${m.socio.nombre}`, guia].filter(Boolean).join(" · ") || null };
    case "CONSIGNACION_ENTREGADA":
      return { titulo: `Entregado a ${d ?? "técnico"}`, detalle: [o && `Desde ${o}`, guia].filter(Boolean).join(" · ") || null };
    case "DEVOLUCION_CONTRATA":
      return { titulo: `Devuelto a ${d ?? "almacén"}`, detalle: [o && `Por ${o}`, guia].filter(Boolean).join(" · ") || null };
    case "ENTRE_ALMACENES":
    case "ENTRE_CONTRATAS":
      return { titulo: `Transferido a ${d ?? "otro almacén"}`, detalle: [o && `Desde ${o}`, guia].filter(Boolean).join(" · ") || null };
    case "DEVOLUCION_CLIENTE":
      return { titulo: `Devuelto al operador${m.socio ? ` (${m.socio.nombre})` : ""}`, detalle: [o && `Desde ${o}`, guia].filter(Boolean).join(" · ") || null };
    case "BAJA":
      return { titulo: "Dado de baja", detalle: o ? `En ${o}` : null };
    case "AJUSTE_INVENTARIO":
      return { titulo: d ? `Ajuste: ingresó a ${d}` : `Ajuste: salió de ${o ?? "almacén"}`, detalle: null };
    default: {
      // Movimientos del sistema anterior (sin tipo de operación)
      const verbo = m.tipo === "ENTRADA" ? `Ingresó a ${d ?? "almacén"}` : m.tipo === "SALIDA" ? `Salió de ${o ?? "almacén"}` : `Movido${o ? ` de ${o}` : ""}${d ? ` a ${d}` : ""}`;
      return { titulo: verbo, detalle: guia };
    }
  }
}

export async function historialEquipo(empresaId: string, id: string) {
  const eq = await db.equipo.findFirst({
    where: { id, empresaId },
    select: {
      id: true, serie: true, mac: true, cmMac: true, mtaMac: true, ua: true, modelo: true, estado: true, observacion: true,
      legacyId: true, createdAt: true, updatedAt: true, productoId: true,
      producto: { select: { id: true, sku: true, nombre: true } },
      almacen: { select: { id: true, nombre: true } },
      ubicacion: { select: { ruta: true } },
      persona: { select: { nombre: true } },
    },
  });
  if (!eq) throw new ErrorNegocio("Equipo no encontrado", 404);

  const conSerie = { series: { has: eq.serie } };
  const [items, materialesOT, retirosOT] = await Promise.all([
    db.movimientoItem.findMany({
      where: { ...conSerie, movimiento: { empresaId }, ...(eq.productoId ? { productoId: eq.productoId } : {}) },
      select: {
        movimiento: {
          select: {
            id: true, tipo: true, tipoOperacion: true, estado: true, referencia: true, fecha: true, validadoEn: true, createdAt: true,
            documento: true, usuario: true, legacyId: true,
            almacenOrigen: { select: { nombre: true } }, almacenDestino: { select: { nombre: true } }, socio: { select: { nombre: true } },
            ordenTrabajo: { select: { id: true, numero: true, clienteNombre: true, direccion: true } },
            ordenTrabajoRetiro: { select: { id: true, numero: true, clienteNombre: true, direccion: true } },
          },
        },
      },
    }),
    // SOT todavía sin liquidar donde el técnico registró la serie (instalada o retirada)
    db.oTMaterial.findMany({ where: { ...conSerie, ot: { empresaId, estado: { not: "LIQUIDADA" } } }, select: { ot: { select: { id: true, numero: true, estado: true, clienteNombre: true, direccion: true, enviadaEn: true, updatedAt: true } } } }),
    db.oTRetiro.findMany({ where: { ...conSerie, ot: { empresaId, estado: { not: "LIQUIDADA" } } }, select: { ot: { select: { id: true, numero: true, estado: true, clienteNombre: true, direccion: true, enviadaEn: true, updatedAt: true } } } }),
  ]);

  const vistos = new Set<string>();
  const eventos: EventoEquipo[] = [];
  for (const { movimiento: m } of items) {
    if (vistos.has(m.id) || m.estado === "CANCELADO") continue;
    vistos.add(m.id);
    const { titulo, detalle } = describir(m);
    const ot = m.ordenTrabajo ?? m.ordenTrabajoRetiro;
    eventos.push({
      fecha: (m.estado === "HECHO" ? m.validadoEn ?? m.fecha : m.createdAt).toISOString(),
      titulo,
      detalle,
      referencia: m.referencia,
      href: m.legacyId ? null : ot ? `/liquidaciones/${ot.id}` : `/${RUTA_CLASE[m.tipo]}/${m.id}`,
      estado: m.estado,
      pendiente: m.estado !== "HECHO",
      antiguo: !!m.legacyId,
    });
  }
  const cliente = (ot: { clienteNombre: string | null; direccion: string | null }) => [ot.clienteNombre, ot.direccion].filter(Boolean).join(" · ") || null;
  for (const { ot } of materialesOT) {
    eventos.push({
      fecha: (ot.enviadaEn ?? ot.updatedAt).toISOString(), titulo: `Registrado como instalado · SOT ${ot.numero}`, detalle: cliente(ot),
      referencia: null, href: `/liquidaciones/${ot.id}`, estado: ot.estado, pendiente: true, antiguo: false,
    });
  }
  for (const { ot } of retirosOT) {
    eventos.push({
      fecha: (ot.enviadaEn ?? ot.updatedAt).toISOString(), titulo: `Registrado como retirado · SOT ${ot.numero}`, detalle: cliente(ot),
      referencia: null, href: `/liquidaciones/${ot.id}`, estado: ot.estado, pendiente: true, antiguo: false,
    });
  }
  // Si ningún documento lo hizo entrar (recepción o retiro en una SOT), se muestra cuándo se registró en Pirwa
  const tieneEntrada = items.some(({ movimiento: m }) => m.tipo === "ENTRADA" && m.estado === "HECHO");
  if (!tieneEntrada) {
    eventos.push({
      fecha: eq.createdAt.toISOString(),
      titulo: eq.legacyId ? "Registrado en Pirwa (traído del sistema anterior)" : "Registrado en Pirwa",
      detalle: null, referencia: null, href: null, estado: "HECHO", pendiente: false, antiguo: !!eq.legacyId,
    });
  }
  eventos.sort((a, b) => b.fecha.localeCompare(a.fecha));

  const { legacyId: _legacy, productoId: _p, ...equipo } = eq;
  return { equipo: { ...equipo, antiguo: !!eq.legacyId }, eventos };
}
