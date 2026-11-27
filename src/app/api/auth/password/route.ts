// POST /api/auth/password { actual, nueva } — el usuario cambia su propia contraseña.
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { usuarioActual } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { cambiarPassword } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const schema = z.object({ actual: z.string().min(1).max(200), nueva: z.string().min(1).max(200) });

export async function POST(req: Request) {
  try {
    const u = await usuarioActual();
    if (!u) throw new ErrorNegocio("Debes iniciar sesión", 401);
    const { actual, nueva } = await leerCuerpo(req, schema);
    await cambiarPassword(u.id, actual, nueva, req);
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
