// GET /api/auth/estado — público: ¿hay usuarios? ¿quién soy?
import { hayUsuarios, usuarioActual } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ ok: true, hayUsuarios: await hayUsuarios(), usuario: await usuarioActual() });
  } catch (e) {
    return respuestaError(e);
  }
}
