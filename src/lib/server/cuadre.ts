// Cuadre de material por técnico: en un periodo, por producto,
//   saldo al inicio + recibido + retirado a clientes − instalado en SOT − devuelto ± ajustes = debería tener.
// Solo cuenta documentos VALIDADOS (lo que de verdad movió stock). El saldo final sale del stock actual
// (descontando lo que pasó después del periodo) y el inicial se calcula hacia atrás, como el kardex.
// Además: equipos con serie que tiene cada técnico y cuántos días llevan en su poder sin instalarse.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";
import { reservasPorUbicacion } from "@/lib/server/reservas";

const DIA = 86_400_000;

/** "2026-11-01" → inicio del día en Lima; con `fin`, el final del día. */
export function fechaLima(s: string, fin = false): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new ErrorNegocio("Fecha no válida (AAAA-MM-DD)");
  return new Date(`${s}T${fin ? "23:59:59.999" : "00:00:00.000"}-05:00`);
}

interface Mov { recibido: number; retirado: number; instalado: number; devuelto: number; ajuste: number; despues: number }
const vacio = (): Mov => ({ recibido: 0, retirado: 0, instalado: 0, devuelto: 0, ajuste: 0, despues: 0 });

async function tecnicosVisibles(u: UsuarioSesion, almacenId?: string) {
  if (u.rol === "TECNICO") throw new ErrorNegocio("El cuadre lo revisa logística o el almacén", 403);
  const tecnicos = await db.almacen.findMany({
    where: {
      empresaId: u.empresaId,
      padreId: u.rol === "ALMACENERO" ? u.almacenId ?? "—" : { not: null },
      ...(almacenId ? { id: almacenId } : { activo: true }),
    },
    select: { id: true, nombre: true, codigo: true, padre: { select: { id: true, nombre: true } }, persona: { select: { nombre: true } } },
    orderBy: { nombre: "asc" },
  });
  if (almacenId && !tecnicos.length) throw new ErrorNegocio(u.rol === "ALMACENERO" ? "Ese técnico no es de tu zona" : "Técnico no encontrado", 404);
  return tecnicos;
}

/** Movimientos validados desde `desde` de esos almacenes, clasificados por almacén y producto. */
async function movimientosPorTecnico(empresaId: string, ids: string[], desde: Date, hasta: Date) {
  const items = await db.movimientoItem.findMany({
    where: {
      movimiento: {
        empresaId, estado: "HECHO", fecha: { gte: desde },
        OR: [{ almacenOrigenId: { in: ids } }, { almacenDestinoId: { in: ids } }],
      },
    },
    select: { productoId: true, cantidad: true, movimiento: { select: { fecha: true, tipoOperacion: true, almacenOrigenId: true, almacenDestinoId: true } } },
  });
  const set = new Set(ids);
  const porAlm = new Map<string, Map<string, Mov>>();
  const fila = (alm: string, prod: string) => {
    let m = porAlm.get(alm);
    if (!m) { m = new Map(); porAlm.set(alm, m); }
    let f = m.get(prod);
    if (!f) { f = vacio(); m.set(prod, f); }
    return f;
  };
  for (const it of items) {
    const { fecha, tipoOperacion: op, almacenOrigenId: o, almacenDestinoId: d } = it.movimiento;
    if (o && d && o === d) continue; // cambio de ubicación dentro del mismo almacén (p. ej. RETIRO → STOCK)
    const tarde = fecha > hasta;
    if (d && set.has(d)) {
      const f = fila(d, it.productoId);
      if (tarde) f.despues += it.cantidad;
      else if (op === "LIQUIDACION_OT") f.retirado += it.cantidad;
      else if (op === "AJUSTE_INVENTARIO") f.ajuste += it.cantidad;
      else f.recibido += it.cantidad;
    }
    if (o && set.has(o)) {
      const f = fila(o, it.productoId);
      if (tarde) f.despues -= it.cantidad;
      else if (op === "LIQUIDACION_OT") f.instalado += it.cantidad;
      else if (op === "AJUSTE_INVENTARIO") f.ajuste -= it.cantidad;
      else f.devuelto += it.cantidad;
    }
  }
  return porAlm;
}

async function stockPorTecnico(ids: string[]) {
  const filas = await db.stock.groupBy({ by: ["almacenId", "productoId"], where: { almacenId: { in: ids } }, _sum: { cantidad: true } });
  const m = new Map<string, Map<string, number>>();
  for (const f of filas) {
    if (!m.has(f.almacenId)) m.set(f.almacenId, new Map());
    m.get(f.almacenId)!.set(f.productoId, f._sum.cantidad ?? 0);
  }
  return m;
}

function combinar(movs: Map<string, Mov> | undefined, stock: Map<string, number> | undefined) {
  const prods = new Set([...(movs?.keys() ?? []), ...(stock?.keys() ?? [])]);
  return [...prods].map((productoId) => {
    const m = movs?.get(productoId) ?? vacio();
    const actual = stock?.get(productoId) ?? 0;
    const final = actual - m.despues; // lo que tenía al cierre del periodo
    const inicial = final - (m.recibido + m.retirado - m.instalado - m.devuelto + m.ajuste);
    return { productoId, inicial, recibido: m.recibido, retirado: m.retirado, instalado: m.instalado, devuelto: m.devuelto, ajuste: m.ajuste, final, actual };
  });
}

/** Resumen de todos los técnicos visibles (una fila por técnico). */
export async function resumenCuadre(u: UsuarioSesion, desde: Date, hasta: Date) {
  const tecnicos = await tecnicosVisibles(u);
  const ids = tecnicos.map((t) => t.id);
  if (!ids.length) return { tecnicos: [] };
  const [movs, stock, equipos] = await Promise.all([
    movimientosPorTecnico(u.empresaId, ids, desde, hasta),
    stockPorTecnico(ids),
    db.equipo.groupBy({ by: ["almacenId"], where: { almacenId: { in: ids }, estado: { not: "DESPACHADO" } }, _count: { _all: true }, _min: { updatedAt: true } }),
  ]);
  const prodIds = new Set<string>();
  for (const m of [...movs.values(), ...stock.values()]) for (const k of m.keys()) prodIds.add(k);
  const precios = new Map((await db.producto.findMany({ where: { id: { in: [...prodIds] } }, select: { id: true, precio: true } })).map((p) => [p.id, p.precio ?? 0]));
  const eqPor = new Map(equipos.map((e) => [e.almacenId!, e]));
  const ahora = Date.now();

  return {
    tecnicos: tecnicos.map((t) => {
      const filas = combinar(movs.get(t.id), stock.get(t.id));
      const suma = (k: "recibido" | "retirado" | "instalado" | "devuelto" | "final") => filas.reduce((s, f) => s + f[k], 0);
      const valor = filas.reduce((s, f) => s + Math.max(0, f.final) * (precios.get(f.productoId) ?? 0), 0);
      const eq = eqPor.get(t.id);
      return {
        id: t.id, nombre: t.persona?.nombre ?? t.nombre, almacen: t.nombre, zona: t.padre?.nombre ?? null,
        recibido: suma("recibido"), retirado: suma("retirado"), instalado: suma("instalado"), devuelto: suma("devuelto"),
        enSuPoder: suma("final"), valor: Math.round(valor * 100) / 100,
        equipos: eq?._count._all ?? 0,
        diasEquipoMasAntiguo: eq?._min.updatedAt ? Math.floor((ahora - eq._min.updatedAt.getTime()) / DIA) : null,
      };
    }),
  };
}

/** Detalle de un técnico: producto por producto y sus equipos con serie. */
export async function detalleCuadre(u: UsuarioSesion, almacenId: string, desde: Date, hasta: Date) {
  const [t] = await tecnicosVisibles(u, almacenId);
  const [movs, stock, reservas, equipos] = await Promise.all([
    movimientosPorTecnico(u.empresaId, [t.id], desde, hasta),
    stockPorTecnico([t.id]),
    reservasPorUbicacion(db, t.id),
    db.equipo.findMany({
      where: { almacenId: t.id, estado: { not: "DESPACHADO" } },
      select: { id: true, serie: true, estado: true, updatedAt: true, producto: { select: { nombre: true } }, ubicacion: { select: { ruta: true } } },
      orderBy: { updatedAt: "asc" },
      take: 500,
    }),
  ]);
  const filas = combinar(movs.get(t.id), stock.get(t.id));
  const reservadoPorProd = new Map<string, number>();
  for (const [k, n] of reservas) {
    const prod = k.split("|")[1];
    reservadoPorProd.set(prod, (reservadoPorProd.get(prod) ?? 0) + n);
  }
  const productos = await db.producto.findMany({
    where: { id: { in: filas.map((f) => f.productoId) } },
    select: { id: true, sku: true, nombre: true, udm: true, precio: true, requiereSerie: true },
  });
  const porId = new Map(productos.map((p) => [p.id, p]));

  // Desde cuándo tiene cada equipo: el último documento validado que lo hizo entrar a su almacén
  const series = equipos.map((e) => e.serie);
  const llegadas = new Map<string, Date>();
  if (series.length) {
    const entradas = await db.movimientoItem.findMany({
      where: { series: { hasSome: series }, movimiento: { estado: "HECHO", almacenDestinoId: t.id } },
      select: { series: true, movimiento: { select: { fecha: true } } },
    });
    for (const it of entradas) for (const s of it.series) {
      const prev = llegadas.get(s);
      if (!prev || it.movimiento.fecha > prev) llegadas.set(s, it.movimiento.fecha);
    }
  }
  const ahora = Date.now();

  return {
    tecnico: { id: t.id, nombre: t.persona?.nombre ?? t.nombre, almacen: t.nombre, zona: t.padre?.nombre ?? null },
    productos: filas
      .filter((f) => porId.has(f.productoId))
      .map((f) => {
        const p = porId.get(f.productoId)!;
        return { ...f, sku: p.sku, nombre: p.nombre, udm: p.udm, precio: p.precio ?? 0, requiereSerie: p.requiereSerie, reservado: reservadoPorProd.get(f.productoId) ?? 0 };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    equipos: equipos
      .map((e) => {
        const desde = llegadas.get(e.serie) ?? e.updatedAt;
        return { id: e.id, serie: e.serie, estado: e.estado, producto: e.producto?.nombre ?? "—", ubicacion: e.ubicacion?.ruta.split("/").pop() ?? null, desde: desde.toISOString(), dias: Math.floor((ahora - desde.getTime()) / DIA) };
      })
      .sort((a, b) => b.dias - a.dias),
  };
}
