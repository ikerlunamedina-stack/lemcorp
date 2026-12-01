// /api/v1/reabastecimiento   (el TÉCNICO sobre SU almacén; logística o el almacenero de la zona indicando ?almacenId= del técnico)
//  GET  [?almacenId=]                 → productos del técnico, lo disponible en su zona y sus solicitudes/entregas
//  POST { items:[{productoId,cantidad}], nota?, almacenId? } → crea la solicitud (transferencia zona → técnico, en revisión)
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { crearPedidoTecnico, datosReabastecimiento } from "@/lib/server/reabastecimiento";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, ...(await datosReabastecimiento(u, new URL(req.url).searchParams.get("almacenId"))) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const { items, nota, almacenId } = await leerCuerpo(req, z.object({
      items: z.array(z.object({ productoId: z.string().min(1), cantidad: z.number().int().positive().max(100000) })).min(1).max(200),
      nota: z.string().max(500).optional(),
      almacenId: z.string().max(80).optional(),
    }));
    const documento = await crearPedidoTecnico(u, items, nota, almacenId);
    await registrar(u, "Pidió material", "Transferencia", { id: documento.id, ref: documento.referencia, detalle: `${items.length} producto(s)` });
    return Response.json({ ok: true, documento: { id: documento.id, referencia: documento.referencia } }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
