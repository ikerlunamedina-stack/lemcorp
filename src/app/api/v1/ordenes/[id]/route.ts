// /api/v1/ordenes/[id]
//  GET                → detalle (cualquier rol)
//  PUT  { ...ot }     → edita (PENDIENTE: el técnico · LISTA/en aprobación: logística corrige). La SOT no cambia.
//  POST { accion }    → enviar | devolver | liquidar | cancelar | reabrir (reabrir: ADMIN o SUPERVISOR)
import { ACCION_OT, registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { accionOT, actualizarOT, obtenerOT } from "@/lib/server/ordenes";
import { esLogistica } from "@/lib/auth-shared";
import { exigirPermisoOT, exigirVerOT, fechaAtencion, otSchema } from "../esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const orden = await obtenerOT(id, u.empresaId);
    exigirVerOT(u, orden.almacenId);
    return Response.json({ ok: true, orden });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const actual = await obtenerOT(id, u.empresaId);
    exigirPermisoOT(u, actual.almacenId);
    const d = await leerCuerpo(req, otSchema);
    if (u.rol === "TECNICO") {
      // El técnico solo rellena mientras está "por llenar", y no cambia de almacén ni la nota de logística
      if (actual.estado !== "PENDIENTE") throw new ErrorNegocio("Ya la enviaste: logística la está revisando", 403);
      d.almacenId = actual.almacenId;
      delete d.observacionLogistica;
    }
    exigirPermisoOT(u, d.almacenId);
    const orden = await actualizarOT(id, { ...d, fechaAtencion: fechaAtencion(d.fechaAtencion), empresaId: u.empresaId });
    await registrar(u, u.rol === "TECNICO" ? "Llenó" : "Editó", "SOT", { id, ref: actual.numero });
    return Response.json({ ok: true, orden });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const { accion } = await leerCuerpo(req, z.object({ accion: z.enum(["enviar", "devolver", "liquidar", "cancelar", "reabrir"]) }));
    const actual = await obtenerOT(id, u.empresaId);
    exigirPermisoOT(u, actual.almacenId);
    // Validar, devolver, cancelar y reabrir son de logística; el técnico y el almacenero solo envían
    if (accion !== "enviar" && !esLogistica(u.rol)) {
      throw new ErrorNegocio("Solo logística (supervisor o administrador) puede hacer esto", 403);
    }
    const orden = await accionOT(id, u.empresaId, accion, u.nombre);
    await registrar(u, ACCION_OT[accion] ?? accion, "SOT", { id, ref: orden.numero });
    return Response.json({ ok: true, orden });
  } catch (e) {
    return respuestaError(e);
  }
}
