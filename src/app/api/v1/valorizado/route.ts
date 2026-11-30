// /api/v1/valorizado?fecha=AAAA-MM-DD → stock de cada almacén al cierre de ese día, valorizado (propio / consignado).
//   ADMIN / SUPERVISOR / CONSULTA: todos · ALMACENERO: su almacén y sus técnicos · TÉCNICO: no.
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { fechaLima } from "@/lib/server/cuadre";
import { stockValorizado } from "@/lib/server/valorizado";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
    const fecha = new URL(req.url).searchParams.get("fecha") || hoy;
    return Response.json({ ok: true, fecha, ...(await stockValorizado(u, fechaLima(fecha, true))) });
  } catch (e) {
    return respuestaError(e);
  }
}
