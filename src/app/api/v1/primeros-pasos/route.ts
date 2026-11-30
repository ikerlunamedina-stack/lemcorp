// /api/v1/primeros-pasos
//  GET                                       → pasos para dejar lista la empresa (ADMIN o SUPERVISOR)
//  POST { accion: "zonas", obraId, nombres[] } → crea varios almacenes de zona (ADMIN)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { crearZonas, primerosPasos } from "@/lib/server/primeros-pasos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, ...(await primerosPasos(u)) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const d = await leerCuerpo(req, z.object({ accion: z.literal("zonas"), obraId: z.string().min(1).max(80), nombres: z.array(z.string().max(120)).min(1).max(30) }));
    return Response.json({ ok: true, ...(await crearZonas(u, d.obraId, d.nombres)) });
  } catch (e) {
    return respuestaError(e);
  }
}
