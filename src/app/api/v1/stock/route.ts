// /api/v1/stock?almacenId=...&ubicacionId=...&excluir=<documentoId>
//   → stock por ubicación y producto: cantidad (físico), reservado, en tránsito y disponible.
//   almacenId=general → todos los almacenes de la empresa (cada fila con su almacén).
//   `excluir`: no cuenta lo que reserva ese documento (para verlo desde el propio documento).
import { db } from "@/lib/db";
import { ErrorNegocio, exigirAlmacenDeEmpresa, respuestaError, stockPorAlmacen } from "@/lib/server/inventario";
import { paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { entrantesPorUbicacion, reservasPorUbicacion } from "@/lib/server/reservas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function stockDeAlmacen(almacen: { id: string; nombre: string; codigo: string | null }, ubicacionId?: string, excluir?: string) {
  const [filas, reservas, entrantes] = await Promise.all([
    stockPorAlmacen(almacen.id, ubicacionId),
    reservasPorUbicacion(db, almacen.id, excluir),
    entrantesPorUbicacion(db, almacen.id),
  ]);
  const vistos = new Set<string>();
  const stock = filas.map((f) => {
    const k = `${f.ubicacionId}|${f.productoId}`;
    vistos.add(k);
    const reservado = reservas.get(k) ?? 0;
    return { ...f, reservado, enTransito: entrantes.get(k) ?? 0, disponible: Math.max(0, f.cantidad - reservado), almacenId: almacen.id, almacen: almacen.nombre };
  });
  // Lo que viene en camino a una ubicación que todavía no tiene stock de ese producto
  const faltan = [...entrantes.keys()].filter((k) => !vistos.has(k) && (!ubicacionId || k.startsWith(`${ubicacionId}|`)));
  if (faltan.length) {
    const ids = faltan.map((k) => k.split("|"));
    const [productos, ubicaciones] = await Promise.all([
      db.producto.findMany({ where: { id: { in: ids.map((x) => x[1]) } } }),
      db.ubicacion.findMany({ where: { id: { in: ids.map((x) => x[0]) } }, select: { id: true, ruta: true } }),
    ]);
    const p = new Map(productos.map((x) => [x.id, x])), u = new Map(ubicaciones.map((x) => [x.id, x.ruta]));
    for (const [ubicacionId2, productoId] of ids) {
      const prod = p.get(productoId);
      if (!prod) continue;
      stock.push({
        productoId, ubicacionId: ubicacionId2, ubicacion: u.get(ubicacionId2) ?? "—", sku: prod.sku, nombre: prod.nombre, udm: prod.udm,
        categoria: prod.categoria, requiereSerie: prod.requiereSerie, propiedad: prod.propiedad, precio: prod.precio, cantidad: 0, equiposConSerie: 0,
        reservado: 0, enTransito: entrantes.get(`${ubicacionId2}|${productoId}`) ?? 0, disponible: 0, almacenId: almacen.id, almacen: almacen.nombre,
      });
    }
  }
  return stock;
}

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const q = new URL(req.url).searchParams;
    const almacenId = paramObligatorio(req, "almacenId");
    if (u.rol === "TECNICO" && almacenId !== u.almacenId) throw new ErrorNegocio("Solo puedes ver el stock de tu almacén", 403);
    if (almacenId === "general") {
      const almacenes = await db.almacen.findMany({ where: { empresaId: u.empresaId, activo: true }, select: { id: true, nombre: true, codigo: true }, orderBy: { nombre: "asc" } });
      const partes = await Promise.all(almacenes.map((a) => stockDeAlmacen(a)));
      return Response.json({ ok: true, stock: partes.flat() });
    }
    const almacen = await exigirAlmacenDeEmpresa(almacenId, u.empresaId);
    return Response.json({ ok: true, stock: await stockDeAlmacen(almacen, q.get("ubicacionId") || undefined, q.get("excluir") || undefined) });
  } catch (e) {
    return respuestaError(e);
  }
}
