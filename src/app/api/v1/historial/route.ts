// GET /api/v1/historial?dias=7&entidad=…&usuarioId=… — historial de cambios de la empresa (ADMIN o SUPERVISOR).
// Últimos 1.000 registros del periodo (ver src/lib/server/auditoria.ts).
import { requerirUsuario } from "@/lib/server/auth";
import { listarAuditoria } from "@/lib/server/auditoria";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const q = new URL(req.url).searchParams;
    const dias = Number(q.get("dias")) || 0;
    const desde = dias > 0 ? new Date(Date.now() - dias * 86_400_000) : undefined;
    const registros = await listarAuditoria(u, { desde, entidad: q.get("entidad") || undefined, usuarioId: q.get("usuarioId") || undefined });
    return Response.json({ ok: true, registros });
  } catch (e) {
    return respuestaError(e);
  }
}
