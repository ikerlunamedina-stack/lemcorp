// /api/v1/puesta-a-punto → lo que le falta configurar a la empresa (solo lectura). ADMIN o SUPERVISOR.
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { puestaAPunto } from "@/lib/server/puesta-a-punto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, puntos: await puestaAPunto(u) });
  } catch (e) {
    return respuestaError(e);
  }
}
