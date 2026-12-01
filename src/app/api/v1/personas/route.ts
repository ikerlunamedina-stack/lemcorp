// /api/v1/personas — técnicos / contratistas de la empresa del usuario
//  GET                                   (cualquier rol)
//  POST { nombre, documento?, tipo? }    (ADMIN o SUPERVISOR)
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { crearPersona, listarPersonas, respuestaError } from "@/lib/server/inventario";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  nombre: z.string().max(160),
  documento: z.string().max(20).optional(),
  tipo: z.enum(["TECNICO", "CONTRATISTA", "OTRO"]).optional(),
});

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, personas: await listarPersonas(u.empresaId) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const creado = await crearPersona({ ...(await leerCuerpo(req, schema)), empresaId: u.empresaId });
    await registrar(u, "Creó", "Técnico", { id: creado.id, ref: creado.nombre });
    return Response.json({ ok: true, creado }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
