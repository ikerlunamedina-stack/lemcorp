// /api/v1/stock/reservas?ubicacionId=...&productoId=...  → documentos que reservan ese producto en esa ubicación
import { paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { detalleReservas } from "@/lib/server/reservas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const reservas = await detalleReservas(u.empresaId, paramObligatorio(req, "ubicacionId"), paramObligatorio(req, "productoId"));
    return Response.json({ ok: true, reservas });
  } catch (e) {
    return respuestaError(e);
  }
}
