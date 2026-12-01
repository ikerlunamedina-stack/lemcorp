// /api/v1/herramientas
//  GET                    → herramientas y EPP por técnico y por producto (categoría "Herramientas…" o "EPP…")
//  POST { almacenId }     → crea en borrador la devolución de todas las herramientas de ese técnico a su zona
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { exigirPermisoDocumento } from "@/app/api/v1/documentos/esquema";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { crearDevolucionHerramientas, listarHerramientas } from "@/lib/server/herramientas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, ...(await listarHerramientas(u)) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const { almacenId } = await leerCuerpo(req, z.object({ almacenId: z.string().min(1).max(80) }));
    exigirPermisoDocumento(u, "TRANSFERENCIA", { almacenOrigenId: almacenId });
    const documento = await crearDevolucionHerramientas(u, almacenId);
    await registrar(u, "Creó devolución de herramientas", "Transferencia", { id: documento.id, ref: documento.referencia });
    return Response.json({ ok: true, documento }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
