// /api/v1/movimientos — últimos movimientos de un almacén (solo lectura)
//  GET  ?almacenId=...&limite=50                                   (cualquier rol)
// Ya no se registran movimientos directos aquí: todo pasa por documentos con su flujo
// (Recepciones, Transferencias, Salidas, Ajustes → borrador, revisión, aprobación, validación).
import { exigirAlmacenDeEmpresa, listarMovimientos, respuestaError } from "@/lib/server/inventario";
import { requerirUsuario } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const url = new URL(req.url);
    const almacenId = url.searchParams.get("almacenId") || undefined;
    if (almacenId) await exigirAlmacenDeEmpresa(almacenId, u.empresaId);
    const movimientos = await listarMovimientos({
      empresaId: u.empresaId,
      almacenId,
      limite: Number(url.searchParams.get("limite")) || undefined,
    });
    return Response.json({ ok: true, movimientos });
  } catch (e) {
    return respuestaError(e);
  }
}
