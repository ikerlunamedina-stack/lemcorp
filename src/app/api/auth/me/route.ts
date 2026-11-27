// GET /api/auth/me — usuario de la sesión actual.
import { usuarioActual } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const usuario = await usuarioActual();
    if (!usuario) return Response.json({ ok: false, error: "Sin sesión" }, { status: 401 });
    return Response.json({ ok: true, usuario });
  } catch (e) {
    return respuestaError(e);
  }
}
