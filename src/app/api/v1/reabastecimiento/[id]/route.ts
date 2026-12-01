// /api/v1/reabastecimiento/[id]   (solo el TÉCNICO destinatario)
//  POST { accion: "confirmar" | "cancelar" | "reportar", nota? }
//   confirmar → recibió el material: se valida y se mueve el stock
//   cancelar  → anula su pedido mientras el almacén no lo despacha
//   reportar  → algo no cuadra: vuelve a borrador con su nota para que el almacén lo corrija
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { accionTecnico } from "@/lib/server/reabastecimiento";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const u = await requerirUsuario("TECNICO");
    const { id } = await params;
    const { accion, nota } = await leerCuerpo(req, z.object({ accion: z.enum(["confirmar", "cancelar", "reportar"]), nota: z.string().max(500).optional() }));
    const d = await accionTecnico(u, id, accion, nota);
    await registrar(u, accion === "confirmar" ? "Confirmó que recibió" : accion === "cancelar" ? "Canceló su pedido" : "Reportó un problema", "Transferencia", { id: d.id, ref: d.referencia, detalle: nota ?? null });
    return Response.json({ ok: true, documento: { id: d.id, referencia: d.referencia, estado: d.estado } });
  } catch (e) {
    return respuestaError(e);
  }
}
