// POST /api/v1/usuarios/reset { id } — solo ADMIN: nueva contraseña temporal + cierra sus sesiones.
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { restablecerPassword } from "@/lib/server/usuarios";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const admin = await requerirUsuario("ADMIN");
    const { id } = await leerCuerpo(req, z.object({ id: z.string().min(1) }));
    return Response.json({ ok: true, ...(await restablecerPassword(admin, id)) });
  } catch (e) {
    return respuestaError(e);
  }
}
