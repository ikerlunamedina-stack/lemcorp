// /api/v1/retirados
//  GET                                         → equipos por devolver (retirados y averiados), por técnico y por almacén
//  POST { almacenId, equipoIds[], socioId? }   → crea en borrador la devolución de esos equipos:
//       de un técnico → transferencia a su almacén de zona · de un almacén → salida al operador (socioId)
//  Mismos permisos que los documentos (el almacenero solo desde su almacén; consulta y técnico, no).
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { exigirPermisoDocumento } from "@/app/api/v1/documentos/esquema";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { db } from "@/lib/db";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { crearDevolucion, listarRetirados } from "@/lib/server/retirados";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, ...(await listarRetirados(u)) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const d = await leerCuerpo(req, z.object({
      almacenId: z.string().min(1).max(80),
      equipoIds: z.array(z.string().min(1).max(80)).min(1).max(1000),
      socioId: z.string().max(80).optional(),
    }));
    const alm = await db.almacen.findFirst({ where: { id: d.almacenId, empresaId: u.empresaId }, select: { padreId: true, persona: { select: { id: true } } } });
    if (!alm) throw new ErrorNegocio("Almacén no encontrado", 404);
    const esTecnico = !!alm.padreId || !!alm.persona;
    exigirPermisoDocumento(u, esTecnico ? "TRANSFERENCIA" : "SALIDA", { almacenOrigenId: d.almacenId });
    const documento = await crearDevolucion(u, d);
    await registrar(u, "Creó devolución de equipos", documento.clase === "salidas" ? "Salida" : "Transferencia", { id: documento.id, ref: documento.referencia, detalle: `${d.equipoIds.length} equipo(s)` });
    return Response.json({ ok: true, documento }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
