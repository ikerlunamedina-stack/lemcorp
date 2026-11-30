// Consumo por SOT: cada SOT liquidada en el periodo con lo instalado (materiales y equipos con serie),
// lo retirado al cliente y su valor (cantidad × precio del producto). Sirve para cuadrar con el operador.
import type { Prisma } from "@prisma/client";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

const TOPE = 3000;
const r2 = (x: number) => Math.round(x * 100) / 100;

export async function consumoPorSot(u: UsuarioSesion, desde: Date, hasta: Date, f: { almacenId?: string; q?: string }) {
  if (u.rol === "TECNICO") throw new ErrorNegocio("El técnico ve sus SOT en su vista", 403);
  const zona = u.rol === "ALMACENERO" ? { padreId: u.almacenId ?? "—" } : {};
  const where: Prisma.OrdenTrabajoWhereInput = {
    empresaId: u.empresaId,
    estado: "LIQUIDADA",
    liquidadaEn: { gte: desde, lte: hasta },
    ...(f.almacenId ? { almacenId: f.almacenId } : {}),
    ...(u.rol === "ALMACENERO" ? { almacen: zona } : {}),
    ...(f.q ? { numero: { contains: f.q.trim().toUpperCase() } } : {}),
  };
  const [ots, total, servicios, tecnicos] = await Promise.all([
    db.ordenTrabajo.findMany({
      where, orderBy: { liquidadaEn: "desc" }, take: TOPE,
      select: {
        id: true, numero: true, clienteNombre: true, clienteDocumento: true, direccion: true, numeroActa: true, liquidadaEn: true, servicioId: true,
        almacen: { select: { id: true, nombre: true, persona: { select: { nombre: true } } } },
        materiales: { select: { cantidad: true, series: true, producto: { select: { sku: true, nombre: true, udm: true, precio: true } } } },
        retiros: { select: { cantidad: true, series: true, producto: { select: { sku: true, nombre: true } } } },
      },
    }),
    db.ordenTrabajo.count({ where }),
    db.servicioOT.findMany({ where: { empresaId: u.empresaId }, select: { id: true, nombre: true, parentId: true } }),
    db.almacen.findMany({
      where: { empresaId: u.empresaId, padreId: { not: null }, ...zona },
      select: { id: true, nombre: true, persona: { select: { nombre: true } } }, orderBy: { nombre: "asc" },
    }),
  ]);

  // Ruta del servicio (Nivel 1 › Nivel 2 › …) sin consultar uno por uno
  const srv = new Map(servicios.map((s) => [s.id, s]));
  const rutaCache = new Map<string, string>();
  const ruta = (id: string | null): string | null => {
    if (!id) return null;
    if (rutaCache.has(id)) return rutaCache.get(id)!;
    const partes: string[] = [];
    let s = srv.get(id);
    for (let i = 0; s && i < 6; i++) { partes.unshift(s.nombre); s = s.parentId ? srv.get(s.parentId) : undefined; }
    const r = partes.join(" › ");
    rutaCache.set(id, r);
    return r;
  };

  const porProducto = new Map<string, { nombre: string; sku: string; udm: string | null; cantidad: number; valor: number }>();
  const porTecnico = new Map<string, { nombre: string; sots: number; valor: number }>();
  const filas = ots.map((o) => {
    const materiales = o.materiales.map((m) => {
      const precio = m.producto.precio ?? 0;
      const valor = r2(m.cantidad * precio);
      const p = porProducto.get(m.producto.sku) ?? { nombre: m.producto.nombre, sku: m.producto.sku, udm: m.producto.udm, cantidad: 0, valor: 0 };
      p.cantidad += m.cantidad; p.valor += valor; porProducto.set(m.producto.sku, p);
      return { sku: m.producto.sku, nombre: m.producto.nombre, udm: m.producto.udm, cantidad: m.cantidad, series: m.series, precio, valor };
    });
    const valor = r2(materiales.reduce((s, m) => s + m.valor, 0));
    const tecnico = o.almacen.persona?.nombre ?? o.almacen.nombre;
    const t = porTecnico.get(o.almacen.id) ?? { nombre: tecnico, sots: 0, valor: 0 };
    t.sots += 1; t.valor += valor; porTecnico.set(o.almacen.id, t);
    return {
      id: o.id, numero: o.numero, fecha: o.liquidadaEn?.toISOString() ?? null, tecnico, tecnicoId: o.almacen.id,
      servicio: ruta(o.servicioId), cliente: o.clienteNombre, documentoCliente: o.clienteDocumento, direccion: o.direccion, acta: o.numeroActa,
      materiales, retiros: o.retiros.map((x) => ({ sku: x.producto.sku, nombre: x.producto.nombre, cantidad: x.cantidad, series: x.series })),
      equipos: materiales.reduce((s, m) => s + m.series.length, 0), valor,
    };
  });

  return {
    filas, total, tope: TOPE,
    resumen: {
      sots: filas.length,
      valor: r2(filas.reduce((s, x) => s + x.valor, 0)),
      equipos: filas.reduce((s, x) => s + x.equipos, 0),
      retirados: filas.reduce((s, x) => s + x.retiros.reduce((a, r) => a + r.cantidad, 0), 0),
      productos: [...porProducto.values()].map((p) => ({ ...p, valor: r2(p.valor) })).sort((a, b) => b.valor - a.valor || b.cantidad - a.cantidad).slice(0, 8),
      tecnicos: [...porTecnico.values()].map((t) => ({ ...t, valor: r2(t.valor) })).sort((a, b) => b.sots - a.sots),
    },
    opciones: { tecnicos: tecnicos.map((t) => ({ id: t.id, nombre: t.persona?.nombre ?? t.nombre })) },
  };
}
