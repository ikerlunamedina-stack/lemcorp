// POST /api/auth/login { usuario, password }
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { login } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";

const schema = z.object({ usuario: z.string().min(1).max(160), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  try {
    const { usuario, password } = await leerCuerpo(req, schema);
    return Response.json({ ok: true, ...(await login(usuario, password, req)) });
  } catch (e) {
    return respuestaError(e);
  }
}
