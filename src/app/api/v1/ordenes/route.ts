// /api/v1/ordenes — órdenes de trabajo (liquidaciones)
//  GET  ?estado=&almacenId=&obraId=   → { ordenes, contadores }   (cualquier rol)
//  POST { ...ot }                     → crea una SOT en PENDIENTE (para que el técnico la rellene)
import { registrar } from "@/lib/server/auditoria";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { crearOT, listarOTs } from "@/lib/server/ordenes";
import { exigirPermisoOT, fechaAtencion, otSchema } from "./esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ESTADOS = ["PENDIENTE", "LISTA", "LIQUIDADA", "CANCELADA"] as const;
type Estado = (typeof ESTADOS)[number];

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const q = new URL(req.url).searchParams;
    const estado = q.get("estado");
    if (estado && !ESTADOS.includes(estado as Estado)) throw new ErrorNegocio("Estado no válido");
    const r = await listarOTs(u.empresaId, {
      estado: (estado as Estado) || undefined,
      // El técnico solo ve las suyas, pida lo que pida
      almacenId: u.rol === "TECNICO" ? u.almacenId ?? "-" : q.get("almacenId") || undefined,
      obraId: q.get("obraId") || undefined,
    });
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    // Las SOT las crea logística (una a una o con la carga masiva)
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const d = await leerCuerpo(req, otSchema);
    exigirPermisoOT(u, d.almacenId);
    const orden = await crearOT({ ...d, fechaAtencion: fechaAtencion(d.fechaAtencion), empresaId: u.empresaId, usuario: u.nombre });
    await registrar(u, "Creó", "SOT", { id: orden.id, ref: orden.numero });
    return Response.json({ ok: true, orden }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
