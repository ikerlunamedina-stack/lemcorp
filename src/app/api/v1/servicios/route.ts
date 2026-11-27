// /api/v1/servicios — catálogo de servicios en árbol (por obra)
//  GET   ?obraId=...                         (cualquier rol)
//  POST  { obraId, parentId?, nombre }       (ADMIN o SUPERVISOR)
//  PATCH { id, nombre?, activo? }            (ADMIN o SUPERVISOR)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { actualizarServicio, crearServicio, listarServicios } from "@/lib/server/ordenes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const obraId = new URL(req.url).searchParams.get("obraId") || undefined;
    return Response.json({ ok: true, servicios: await listarServicios(u.empresaId, obraId) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const d = await leerCuerpo(req, z.object({ obraId: z.string().min(1), parentId: z.string().optional().nullable(), nombre: z.string().min(1).max(120) }));
    return Response.json({ ok: true, servicio: await crearServicio({ ...d, empresaId: u.empresaId }) }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const d = await leerCuerpo(req, z.object({ id: z.string().min(1), nombre: z.string().min(1).max(120).optional(), activo: z.boolean().optional() }));
    return Response.json({ ok: true, servicio: await actualizarServicio({ ...d, empresaId: u.empresaId }) });
  } catch (e) {
    return respuestaError(e);
  }
}
