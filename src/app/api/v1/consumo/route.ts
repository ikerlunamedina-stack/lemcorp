// /api/v1/consumo?desde=AAAA-MM-DD&hasta=AAAA-MM-DD[&almacenId=<técnico>][&q=<SOT>]
//   → SOT liquidadas en el periodo con lo instalado, lo retirado y su valor; resumen por producto y por técnico.
//   ADMIN / SUPERVISOR / CONSULTA: todas · ALMACENERO: técnicos de su zona · TÉCNICO: no.
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { fechaLima } from "@/lib/server/cuadre";
import { consumoPorSot } from "@/lib/server/consumo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const p = new URL(req.url).searchParams;
    const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
    const desde = fechaLima(p.get("desde") || `${hoy.slice(0, 8)}01`);
    const hasta = fechaLima(p.get("hasta") || hoy, true);
    if (desde > hasta) throw new ErrorNegocio("La fecha inicial es posterior a la final");
    const datos = await consumoPorSot(u, desde, hasta, { almacenId: p.get("almacenId") || undefined, q: p.get("q")?.slice(0, 40) || undefined });
    return Response.json({ ok: true, ...datos });
  } catch (e) {
    return respuestaError(e);
  }
}
