// Equipos por devolver: los retirados en casa del cliente (ubicación RETIRO, estado EN_RETIRO) y los averiados.
//  1. En poder de técnicos → "Devolver al almacén": transferencia Devolución de contrata (técnico → su zona),
//     cada equipo a la misma ubicación (RETIRO / AVERIADOS) del almacén de zona.
//  2. En almacenes → "Devolver al operador": salida Devolución al cliente (operador) desde ese almacén.
// Los documentos se crean en BORRADOR para completar la guía y seguir el flujo normal (revisión, aprobación, validación).
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { crearDocumento } from "@/lib/server/documentos";
import { ErrorNegocio } from "@/lib/server/inventario";
import { seriesReservadas } from "@/lib/server/reservas";

const DIA = 86_400_000;

/** Series de esos almacenes que ya están en un documento pendiente (también en borrador): no se vuelven a elegir. */
async function seriesEnDocumentos(almacenIds: string[]) {
  const set = new Set<string>();
  for (const id of almacenIds) for (const s of await seriesReservadas(db, id)) set.add(s);
  if (almacenIds.length) {
    const borradores = await db.movimientoItem.findMany({
      where: { movimiento: { estado: "BORRADOR", almacenOrigenId: { in: almacenIds } }, NOT: { series: { isEmpty: true } } },
      select: { series: true },
    });
    for (const it of borradores) for (const s of it.series) set.add(s);
  }
  return set;
}
const POR_DEVOLVER = ["EN_RETIRO", "AVERIADO"] as const;

export async function listarRetirados(u: UsuarioSesion) {
  if (u.rol === "TECNICO") throw new ErrorNegocio("El técnico ve sus equipos en Mi stock", 403);
  // El almacenero ve su almacén y los técnicos de su zona
  const filtroAlm = u.rol === "ALMACENERO" ? { OR: [{ id: u.almacenId ?? "—" }, { padreId: u.almacenId ?? "—" }] } : {};
  const equipos = await db.equipo.findMany({
    where: { empresaId: u.empresaId, estado: { in: [...POR_DEVOLVER] }, almacen: { ...filtroAlm } },
    select: {
      id: true, serie: true, estado: true, updatedAt: true, productoId: true, ubicacionId: true,
      producto: { select: { nombre: true, sku: true } },
      ubicacion: { select: { codigo: true } },
      almacen: { select: { id: true, nombre: true, padreId: true, padre: { select: { nombre: true } }, persona: { select: { nombre: true } } } },
    },
    orderBy: { updatedAt: "asc" },
    take: 3000,
  });

  // SOT en que se retiró y desde cuándo está en ese almacén (último documento que lo hizo entrar)
  const series = equipos.map((e) => e.serie);
  const llegada = new Map<string, { fecha: Date; sot: string | null }>();
  if (series.length) {
    const items = await db.movimientoItem.findMany({
      where: { series: { hasSome: series }, movimiento: { empresaId: u.empresaId, estado: "HECHO", almacenDestinoId: { not: null } } },
      select: { series: true, movimiento: { select: { fecha: true, almacenDestinoId: true, ordenTrabajoRetiro: { select: { numero: true } } } } },
    });
    const almDe = new Map(equipos.map((e) => [e.serie, e.almacen?.id]));
    for (const it of items) for (const s of it.series) {
      if (almDe.get(s) !== it.movimiento.almacenDestinoId) continue;
      const prev = llegada.get(s);
      if (!prev || it.movimiento.fecha > prev.fecha) llegada.set(s, { fecha: it.movimiento.fecha, sot: it.movimiento.ordenTrabajoRetiro?.numero ?? null });
    }
  }

  // Series ya puestas en un documento pendiente (no se pueden volver a elegir)
  const reservadas = await seriesEnDocumentos([...new Set(equipos.map((e) => e.almacen!.id))]);

  const ahora = Date.now();
  const grupos = new Map<string, {
    almacenId: string; nombre: string; esTecnico: boolean; zona: string | null;
    equipos: { id: string; serie: string; estado: string; producto: string; sku: string; ubicacion: string | null; sot: string | null; dias: number; enDocumento: boolean }[];
  }>();
  for (const e of equipos) {
    const a = e.almacen!;
    const esTecnico = !!a.padreId || !!a.persona;
    let g = grupos.get(a.id);
    if (!g) {
      g = { almacenId: a.id, nombre: a.persona?.nombre ?? a.nombre, esTecnico, zona: a.padre?.nombre ?? null, equipos: [] };
      grupos.set(a.id, g);
    }
    const ll = llegada.get(e.serie);
    g.equipos.push({
      id: e.id, serie: e.serie, estado: e.estado, producto: e.producto?.nombre ?? "—", sku: e.producto?.sku ?? "",
      ubicacion: e.ubicacion?.codigo ?? null, sot: ll?.sot ?? null,
      dias: Math.floor((ahora - (ll?.fecha ?? e.updatedAt).getTime()) / DIA), enDocumento: reservadas.has(e.serie),
    });
  }
  const lista = [...grupos.values()].map((g) => ({ ...g, equipos: g.equipos.sort((x, y) => y.dias - x.dias) }));
  return {
    tecnicos: lista.filter((g) => g.esTecnico).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    almacenes: lista.filter((g) => !g.esTecnico).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
  };
}

/** Ubicación con ese código en el almacén (RETIRO / AVERIADOS); se crea si no existe. */
async function ubicacionPorCodigo(almacen: { id: string; empresaId: string; codigo: string | null }, codigo: string) {
  const u = await db.ubicacion.findFirst({ where: { almacenId: almacen.id, codigo } });
  if (u) return u;
  return db.ubicacion.create({ data: { empresaId: almacen.empresaId, almacenId: almacen.id, codigo, ruta: `${almacen.codigo ?? "ALM"}/${codigo}` } });
}

/**
 * Crea la devolución (en borrador) de los equipos elegidos de un almacén:
 * de un técnico → transferencia a su almacén de zona; de un almacén → salida al operador (socioId).
 */
export async function crearDevolucion(u: UsuarioSesion, d: { almacenId: string; equipoIds: string[]; socioId?: string }) {
  const almacen = await db.almacen.findFirst({
    where: { id: d.almacenId, empresaId: u.empresaId },
    select: { id: true, empresaId: true, codigo: true, nombre: true, padreId: true, padre: { select: { id: true, empresaId: true, codigo: true, activo: true } }, persona: { select: { id: true } } },
  });
  if (!almacen) throw new ErrorNegocio("Almacén no encontrado", 404);
  const equipos = await db.equipo.findMany({
    where: { id: { in: d.equipoIds }, empresaId: u.empresaId, almacenId: almacen.id, estado: { in: [...POR_DEVOLVER] } },
    select: { serie: true, productoId: true, ubicacionId: true, ubicacion: { select: { codigo: true } } },
  });
  if (!equipos.length) throw new ErrorNegocio("Elige al menos un equipo por devolver");
  if (equipos.some((e) => !e.productoId || !e.ubicacionId)) throw new ErrorNegocio("Hay equipos sin producto o sin ubicación: revísalos en Equipos y series");
  const ocupadas = await seriesEnDocumentos([almacen.id]);
  const yaEnDoc = equipos.find((e) => ocupadas.has(e.serie));
  if (yaEnDoc) throw new ErrorNegocio(`La serie ${yaEnDoc.serie} ya está en otro documento pendiente`, 409);

  const esTecnico = !!almacen.padreId || !!almacen.persona;
  // Líneas: una por producto y ubicación de origen, con sus series
  const lineas = new Map<string, { productoId: string; ubicacionOrigenId: string; codigo: string; series: string[] }>();
  for (const e of equipos) {
    const k = `${e.productoId}|${e.ubicacionId}`;
    if (!lineas.has(k)) lineas.set(k, { productoId: e.productoId!, ubicacionOrigenId: e.ubicacionId!, codigo: e.ubicacion?.codigo ?? "RETIRO", series: [] });
    lineas.get(k)!.series.push(e.serie);
  }

  if (esTecnico) {
    if (!almacen.padre?.activo || !almacen.padreId) throw new ErrorNegocio("Este técnico no tiene un almacén de zona activo para devolver");
    const destinoUbic = new Map<string, string>();
    for (const l of lineas.values()) if (!destinoUbic.has(l.codigo)) destinoUbic.set(l.codigo, (await ubicacionPorCodigo(almacen.padre, l.codigo)).id);
    const doc = await crearDocumento({
      empresaId: u.empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "DEVOLUCION_CONTRATA",
      almacenOrigenId: almacen.id, almacenDestinoId: almacen.padreId, usuario: u.nombre,
      instrucciones: "Devolución de equipos retirados / averiados al almacén de zona",
      items: [...lineas.values()].map((l) => ({ productoId: l.productoId, cantidad: l.series.length, series: l.series, ubicacionOrigenId: l.ubicacionOrigenId, ubicacionDestinoId: destinoUbic.get(l.codigo)! })),
    });
    return { id: doc.id, referencia: doc.referencia, clase: "transferencias" as const };
  }

  if (!d.socioId) throw new ErrorNegocio("Elige el operador al que se devuelven");
  const doc = await crearDocumento({
    empresaId: u.empresaId, tipo: "SALIDA", tipoOperacion: "DEVOLUCION_CLIENTE",
    almacenOrigenId: almacen.id, socioId: d.socioId, usuario: u.nombre,
    instrucciones: "Devolución de equipos retirados / averiados al operador",
    items: [...lineas.values()].map((l) => ({ productoId: l.productoId, cantidad: l.series.length, series: l.series, ubicacionOrigenId: l.ubicacionOrigenId })),
  });
  return { id: doc.id, referencia: doc.referencia, clase: "salidas" as const };
}
