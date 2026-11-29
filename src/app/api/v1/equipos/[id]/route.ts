// /api/v1/equipos/[id] → datos del equipo y su historial (recepciones, entregas, SOT, retiros, devoluciones).
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { historialEquipo } from "@/lib/server/equipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const u = await requerirUsuario();
    if (u.rol === "TECNICO") throw new ErrorNegocio("El técnico ve sus series en Mi stock", 403);
    const { id } = await params;
    return Response.json({ ok: true, ...(await historialEquipo(u.empresaId, id)) });
  } catch (e) {
    return respuestaError(e);
  }
}
