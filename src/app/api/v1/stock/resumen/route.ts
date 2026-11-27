// /api/v1/stock/resumen → almacenes de la empresa con su número de ítems (productos con stock) y unidades.
// Para la pantalla "Centros de Distribución".
import { db } from "@/lib/db";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    const [almacenes, porAlmacen] = await Promise.all([
      db.almacen.findMany({
        where: { empresaId: u.empresaId, activo: true, obra: { activo: true } },
        select: {
          id: true, nombre: true, codigo: true, tipo: true, padreId: true,
          obra: { select: { id: true, nombre: true } },
          padre: { select: { id: true, nombre: true } },
          persona: { select: { nombre: true } },
        },
        orderBy: { nombre: "asc" },
      }),
      db.stock.groupBy({ by: ["almacenId", "productoId"], where: { almacen: { empresaId: u.empresaId }, cantidad: { gt: 0 } }, _sum: { cantidad: true } }),
    ]);
    const items = new Map<string, number>(), unidades = new Map<string, number>();
    for (const g of porAlmacen) {
      items.set(g.almacenId, (items.get(g.almacenId) ?? 0) + 1);
      unidades.set(g.almacenId, (unidades.get(g.almacenId) ?? 0) + (g._sum.cantidad ?? 0));
    }
    return Response.json({
      ok: true,
      almacenes: almacenes.map((a) => ({
        ...a,
        esContrata: a.tipo === "CONTRATISTA" || !!a.padreId || !!a.persona,
        items: items.get(a.id) ?? 0,
        unidades: unidades.get(a.id) ?? 0,
      })),
    });
  } catch (e) {
    return respuestaError(e);
  }
}
