// Herramientas y EPP por técnico, sin tablas nuevas: son productos con categoría que empieza por
// "Herramienta" (escaleras, fusionadoras, medidores…: se devuelven) o "EPP" (casco, guantes, arnés…: se entregan).
// Se entregan con la transferencia de siempre (el técnico confirma) y se devuelven con una devolución de contrata.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { crearDocumento } from "@/lib/server/documentos";
import { ErrorNegocio } from "@/lib/server/inventario";
import { reservasPorUbicacion, seriesReservadas } from "@/lib/server/reservas";

const DIA = 86_400_000;
export type TipoHerramienta = "HERRAMIENTA" | "EPP";

const norm = (s: string | null) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
export function tipoDeCategoria(categoria: string | null): TipoHerramienta | null {
  const c = norm(categoria);
  if (c.startsWith("HERRAMIENTA")) return "HERRAMIENTA";
  if (c.startsWith("EPP")) return "EPP";
  return null;
}

async function productosHerramienta(empresaId: string) {
  const productos = await db.producto.findMany({
    where: { empresaId, OR: [{ categoria: { startsWith: "herramienta", mode: "insensitive" } }, { categoria: { startsWith: "epp", mode: "insensitive" } }] },
    select: { id: true, sku: true, nombre: true, categoria: true, requiereSerie: true, precio: true },
  });
  return productos.map((p) => ({ ...p, tipo: tipoDeCategoria(p.categoria)! })).filter((p) => p.tipo);
}

export async function listarHerramientas(u: UsuarioSesion) {
  if (u.rol === "TECNICO") throw new ErrorNegocio("El técnico ve sus herramientas en Mi stock", 403);
  const productos = await productosHerramienta(u.empresaId);
  if (!productos.length) return { hayProductos: false, tecnicos: [], productos: [] };
  const ids = productos.map((p) => p.id);
  const porId = new Map(productos.map((p) => [p.id, p]));
  const filtroAlm = u.rol === "ALMACENERO" ? { OR: [{ id: u.almacenId ?? "—" }, { padreId: u.almacenId ?? "—" }] } : {};

  const [stock, equipos] = await Promise.all([
    db.stock.findMany({
      where: { productoId: { in: ids }, cantidad: { gt: 0 }, almacen: { empresaId: u.empresaId, ...filtroAlm } },
      select: {
        productoId: true, cantidad: true,
        almacen: { select: { id: true, nombre: true, activo: true, padreId: true, padre: { select: { nombre: true } }, persona: { select: { nombre: true, activo: true } } } },
      },
    }),
    db.equipo.findMany({
      where: { empresaId: u.empresaId, productoId: { in: ids }, estado: { not: "DESPACHADO" }, almacenId: { not: null } },
      select: { serie: true, productoId: true, almacenId: true },
    }),
  ]);
  const almacenIds = [...new Set(stock.map((s) => s.almacen.id))];
  // Desde cuándo: el último documento validado que hizo entrar ese producto a ese almacén
  const entradas = almacenIds.length
    ? await db.movimientoItem.findMany({
        where: { productoId: { in: ids }, movimiento: { estado: "HECHO", almacenDestinoId: { in: almacenIds } } },
        select: { productoId: true, movimiento: { select: { fecha: true, almacenDestinoId: true } } },
      })
    : [];
  const desde = new Map<string, Date>();
  for (const it of entradas) {
    const k = `${it.movimiento.almacenDestinoId}|${it.productoId}`;
    const prev = desde.get(k);
    if (!prev || it.movimiento.fecha > prev) desde.set(k, it.movimiento.fecha);
  }
  const series = new Map<string, string[]>();
  for (const e of equipos) {
    const k = `${e.almacenId}|${e.productoId}`;
    if (!series.has(k)) series.set(k, []);
    series.get(k)!.push(e.serie);
  }

  const ahora = Date.now();
  type Item = { productoId: string; nombre: string; sku: string; tipo: TipoHerramienta; cantidad: number; series: string[]; desde: string | null; dias: number | null };
  const tecnicos = new Map<string, { almacenId: string; nombre: string; zona: string | null; inactivo: boolean; items: Item[] }>();
  const resumen = new Map<string, { enAlmacenes: number; enTecnicos: number; tecnicos: Set<string> }>();
  for (const s of stock) {
    const a = s.almacen;
    const p = porId.get(s.productoId)!;
    const esTecnico = !!a.padreId || !!a.persona;
    const r = resumen.get(p.id) ?? { enAlmacenes: 0, enTecnicos: 0, tecnicos: new Set<string>() };
    resumen.set(p.id, r);
    if (!esTecnico) { r.enAlmacenes += s.cantidad; continue; }
    r.enTecnicos += s.cantidad;
    r.tecnicos.add(a.id);
    let t = tecnicos.get(a.id);
    if (!t) {
      t = { almacenId: a.id, nombre: a.persona?.nombre ?? a.nombre, zona: a.padre?.nombre ?? null, inactivo: !a.activo || a.persona?.activo === false, items: [] };
      tecnicos.set(a.id, t);
    }
    const k = `${a.id}|${p.id}`;
    const existente = t.items.find((i) => i.productoId === p.id);
    if (existente) { existente.cantidad += s.cantidad; continue; }
    const d = desde.get(k);
    t.items.push({ productoId: p.id, nombre: p.nombre, sku: p.sku, tipo: p.tipo, cantidad: s.cantidad, series: series.get(k) ?? [], desde: d?.toISOString() ?? null, dias: d ? Math.floor((ahora - d.getTime()) / DIA) : null });
  }

  return {
    hayProductos: true,
    tecnicos: [...tecnicos.values()]
      .map((t) => ({ ...t, items: t.items.sort((x, y) => x.tipo.localeCompare(y.tipo) || x.nombre.localeCompare(y.nombre, "es")) }))
      .sort((x, y) => Number(y.inactivo) - Number(x.inactivo) || x.nombre.localeCompare(y.nombre, "es")),
    productos: productos
      .map((p) => {
        const r = resumen.get(p.id);
        return { productoId: p.id, nombre: p.nombre, sku: p.sku, tipo: p.tipo, enAlmacenes: r?.enAlmacenes ?? 0, enTecnicos: r?.enTecnicos ?? 0, tecnicos: r?.tecnicos.size ?? 0 };
      })
      .sort((x, y) => x.tipo.localeCompare(y.tipo) || x.nombre.localeCompare(y.nombre, "es")),
  };
}

/** Devolución (en borrador) de TODAS las herramientas que tiene un técnico (el EPP no se devuelve). */
export async function crearDevolucionHerramientas(u: UsuarioSesion, almacenId: string) {
  const almacen = await db.almacen.findFirst({
    where: { id: almacenId, empresaId: u.empresaId },
    select: { id: true, padreId: true, padre: { select: { activo: true } } },
  });
  if (!almacen) throw new ErrorNegocio("Almacén no encontrado", 404);
  if (!almacen.padreId || !almacen.padre?.activo) throw new ErrorNegocio("Este técnico no tiene un almacén de zona activo para devolver");
  const herramientas = (await productosHerramienta(u.empresaId)).filter((p) => p.tipo === "HERRAMIENTA");
  const porId = new Map(herramientas.map((p) => [p.id, p]));
  const [stock, reservas, ocupadas, equipos] = await Promise.all([
    db.stock.findMany({ where: { almacenId, productoId: { in: [...porId.keys()] }, cantidad: { gt: 0 } }, select: { productoId: true, ubicacionId: true, cantidad: true } }),
    reservasPorUbicacion(db, almacenId),
    seriesReservadas(db, almacenId),
    db.equipo.findMany({ where: { almacenId, productoId: { in: [...porId.keys()] }, estado: { not: "DESPACHADO" } }, select: { serie: true, productoId: true, ubicacionId: true } }),
  ]);
  const items = stock.flatMap((s) => {
    const p = porId.get(s.productoId)!;
    const libre = s.cantidad - (reservas.get(`${s.ubicacionId}|${s.productoId}`) ?? 0);
    if (libre <= 0) return [];
    if (!p.requiereSerie) return [{ productoId: s.productoId, cantidad: libre, ubicacionOrigenId: s.ubicacionId }];
    const ser = equipos.filter((e) => e.productoId === s.productoId && e.ubicacionId === s.ubicacionId && !ocupadas.has(e.serie)).map((e) => e.serie).slice(0, libre);
    return ser.length ? [{ productoId: s.productoId, cantidad: ser.length, series: ser, ubicacionOrigenId: s.ubicacionId }] : [];
  });
  if (!items.length) throw new ErrorNegocio("Este técnico no tiene herramientas libres para devolver (o ya están en otro documento)");
  const doc = await crearDocumento({
    empresaId: u.empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "DEVOLUCION_CONTRATA",
    almacenOrigenId: almacenId, almacenDestinoId: almacen.padreId, usuario: u.nombre,
    instrucciones: "Devolución de herramientas al almacén de zona", items,
  });
  return { id: doc.id, referencia: doc.referencia };
}
