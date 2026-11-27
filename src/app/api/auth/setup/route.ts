// POST /api/auth/setup — crea el primer administrador (solo si no hay ningún usuario).
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { respuestaError } from "@/lib/server/inventario";
import { crearPrimerAdmin } from "@/lib/server/usuarios";

export const runtime = "nodejs";

const schema = z.object({
  empresa: z.string().max(120),
  nombre: z.string().max(120),
  usuario: z.string().max(40),
  password: z.string().max(200),
});

export async function POST(req: Request) {
  try {
    await crearPrimerAdmin(await leerCuerpo(req, schema), req);
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
