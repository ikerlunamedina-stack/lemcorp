// /api/v1/avisos → lo pendiente para el usuario de la sesión (campana de la barra superior). Cualquier rol.
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { avisosDe } from "@/lib/server/avisos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    const avisos = await avisosDe(u);
    return Response.json({ ok: true, avisos, total: avisos.reduce((s, a) => s + a.n, 0) });
  } catch (e) {
    return respuestaError(e);
  }
}
