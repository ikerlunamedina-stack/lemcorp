// /api/v1/equipos/lista?q=&estado=&almacenId=&productoId=
//   → equipos con serie de la empresa (hasta 1000, los más recientes), conteo por estado y opciones de filtros.
//   q busca en serie y MAC. Cualquier rol menos TÉCNICO (el técnico ve sus series en Mi stock).
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { listarEquipos } from "@/lib/server/equipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ESTADOS = ["DISPONIBLE", "AVERIADO", "EN_RETIRO", "DESPACHADO"] as const;

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    if (u.rol === "TECNICO") throw new ErrorNegocio("El técnico ve sus series en Mi stock", 403);
    const p = new URL(req.url).searchParams;
    const estado = p.get("estado");
    if (estado && !ESTADOS.includes(estado as (typeof ESTADOS)[number])) throw new ErrorNegocio("Estado no válido");
    const datos = await listarEquipos(u.empresaId, {
      q: p.get("q")?.slice(0, 60) || undefined,
      estado: (estado as (typeof ESTADOS)[number]) || undefined,
      almacenId: p.get("almacenId") || undefined,
      productoId: p.get("productoId") || undefined,
    });
    return Response.json({ ok: true, ...datos });
  } catch (e) {
    return respuestaError(e);
  }
}
