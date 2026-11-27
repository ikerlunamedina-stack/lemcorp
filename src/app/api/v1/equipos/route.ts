// /api/v1/equipos?almacenId=...&productoId=...&disponibles=1&excluir=<documentoId>
//   → series en ese almacén (para elegirlas). Con disponibles=1 se ocultan las reservadas en otros documentos.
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
    const almacen = await exigirAlmacenDeEmpresa(paramObligatorio(req, "almacenId"), u.empresaId);
    if (u.rol === "TECNICO" && almacen.id !== u.almacenId) throw new ErrorNegocio("Solo puedes ver las series de tu almacén", 403);
    const productoId = paramObligatorio(req, "productoId");
    const ubicacionId = new URL(req.url).searchParams.get("ubicacionId") || undefined;
    const equipos = await db.equipo.findMany({
      where: { empresaId: u.empresaId, almacenId: almacen.id, productoId, ...(ubicacionId ? { ubicacionId } : {}), estado: { not: "DESPACHADO" } },
      orderBy: { serie: "asc" },
      select: { id: true, serie: true, estado: true, mac: true, cmMac: true, ua: true },
      take: 5000,
    });
    const q = new URL(req.url).searchParams;
    if (q.get("disponibles") === "1") {
      const ocupadas = await seriesReservadas(db, almacen.id, q.get("excluir") || undefined);
      return Response.json({ ok: true, equipos: equipos.filter((e) => !ocupadas.has(e.serie)) });
    }
    return Response.json({ ok: true, equipos });
  } catch (e) {
    return respuestaError(e);
  }
}
