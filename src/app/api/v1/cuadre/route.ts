// /api/v1/cuadre?desde=AAAA-MM-DD&hasta=AAAA-MM-DD[&almacenId=<técnico>]
//   sin almacenId → una fila por técnico (recibido, instalado, devuelto, en su poder, equipos)
//   con almacenId → detalle por producto y equipos con serie que tiene ese técnico
//   ADMIN / SUPERVISOR / CONSULTA: todos los técnicos · ALMACENERO: los de su zona · TÉCNICO: no.
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { detalleCuadre, fechaLima, resumenCuadre } from "@/lib/server/cuadre";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const p = new URL(req.url).searchParams;
    const hoy = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10); // fecha de Lima
    const desde = fechaLima(p.get("desde") || `${hoy.slice(0, 8)}01`);
    const hasta = fechaLima(p.get("hasta") || hoy, true);
    if (desde > hasta) throw new ErrorNegocio("La fecha inicial es posterior a la final");
    const almacenId = p.get("almacenId");
    const datos = almacenId ? await detalleCuadre(u, almacenId, desde, hasta) : await resumenCuadre(u, desde, hasta);
    return Response.json({ ok: true, ...datos });
  } catch (e) {
    return respuestaError(e);
  }
}
