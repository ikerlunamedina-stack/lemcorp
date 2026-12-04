// /api/v1/personal/asistencia — asistencia de todo el equipo (ADMIN y logística).
//  GET ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD → { filas } una por persona y día (por defecto: hoy; hasta 62 días)
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { asegurarPersonal } from "@/lib/server/preparar-personal";
import { asistenciaEquipo } from "@/lib/server/personal-equipo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    await asegurarPersonal();
    const q = new URL(req.url).searchParams;
    return Response.json({ ok: true, ...(await asistenciaEquipo(u, q.get("desde"), q.get("hasta"))) });
  } catch (e) {
    return respuestaError(e);
  }
}
