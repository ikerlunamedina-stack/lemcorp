// POST /api/auth/logout — cierra la sesión de este dispositivo.
import { cerrarSesionActual } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";

export async function POST() {
  try {
    await cerrarSesionActual();
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
