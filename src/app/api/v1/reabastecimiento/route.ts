// /api/v1/reabastecimiento   (solo el TÉCNICO, sobre SU almacén)
//  GET                                → sus productos, lo disponible en su zona y sus pedidos/entregas
//  POST { items:[{productoId,cantidad}], nota? } → crea su pedido (transferencia zona → técnico, en revisión)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { crearPedidoTecnico, datosReabastecimiento } from "@/lib/server/reabastecimiento";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario("TECNICO");
    return Response.json({ ok: true, ...(await datosReabastecimiento(u)) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("TECNICO");
    const { items, nota } = await leerCuerpo(req, z.object({
      items: z.array(z.object({ productoId: z.string().min(1), cantidad: z.number().int().positive().max(100000) })).min(1).max(200),
      nota: z.string().max(500).optional(),
    }));
    const documento = await crearPedidoTecnico(u, items, nota);
    return Response.json({ ok: true, documento: { id: documento.id, referencia: documento.referencia } }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
