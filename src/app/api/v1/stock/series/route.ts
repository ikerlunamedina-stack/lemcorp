// /api/v1/stock/series?almacenId=...  → series que hay en el almacén (para "Desglosar por serie"),
// marcando las reservadas en documentos en revisión o aprobados.
import { db } from "@/lib/db";
import { paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, exigirAlmacenDeEmpresa, respuestaError } from "@/lib/server/inventario";
import { seriesReservadas } from "@/lib/server/reservas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const almacenId = paramObligatorio(req, "almacenId");
    if (u.rol === "TECNICO" && almacenId !== u.almacenId) throw new ErrorNegocio("Solo puedes ver el stock de tu almacén", 403);
    const almacenes = almacenId === "general"
      ? (await db.almacen.findMany({ where: { empresaId: u.empresaId, activo: true }, select: { id: true } })).map((a) => a.id)
      : [(await exigirAlmacenDeEmpresa(almacenId, u.empresaId)).id];
    const [equipos, reservadas] = await Promise.all([
      db.equipo.findMany({
        where: { empresaId: u.empresaId, almacenId: { in: almacenes }, estado: { not: "DESPACHADO" }, productoId: { not: null } },
        select: { serie: true, productoId: true, ubicacionId: true, almacenId: true },
        orderBy: { serie: "asc" },
        take: 20000,
      }),
      Promise.all(almacenes.map((a) => seriesReservadas(db, a))),
    ]);
    const ocupadas = new Set(reservadas.flatMap((s) => [...s]));
    return Response.json({ ok: true, series: equipos.map((e) => ({ ...e, reservada: ocupadas.has(e.serie) })) });
  } catch (e) {
    return respuestaError(e);
  }
}
