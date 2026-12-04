// /api/v1/tareas — tareas con plazo (sección Personal). Cualquier usuario ve y mueve las suyas (también el técnico);
// el ADMIN y logística las asignan y ven las de todo el equipo.
//  GET ?todas=1&asignadoId=…                                      → { tareas, personas? }
//  POST   { titulo, descripcion?, asignadoId, prioridad?, fechaLimite? }  → { tarea }    (solo logística)
//  PATCH  { id, estado?, nota?, ...campos }                          → { tarea }
//  DELETE ?id=…                                                     → borra (solo logística)
import { z } from "zod";
import { leerCuerpo, paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { registrar } from "@/lib/server/auditoria";
import { respuestaError } from "@/lib/server/inventario";
import { asegurarPersonal } from "@/lib/server/preparar-personal";
import { personasDeEmpresa } from "@/lib/server/personal-equipo";
import { borrarTarea, cambiarTarea, crearTarea, esLogisticaPersonal, listarTareas } from "@/lib/server/tareas-justificaciones";
import { ESTADO_TAREA, type EstadoTarea } from "@/lib/personal-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const campos = {
  titulo: z.string().max(400).optional(),
  descripcion: z.string().max(4000).nullable().optional(),
  asignadoId: z.string().max(80).optional(),
  prioridad: z.string().max(10).optional(),
  fechaLimite: z.string().max(40).nullable().optional(),
};

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const q = new URL(req.url).searchParams;
    const todas = q.get("todas") === "1" && esLogisticaPersonal(u);
    const [tareas, personas] = await Promise.all([
      listarTareas(u, { todas, asignadoId: q.get("asignadoId") }),
      todas ? personasDeEmpresa(u.empresaId) : Promise.resolve(undefined),
    ]);
    return Response.json({ ok: true, tareas, ...(personas ? { personas } : {}) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const tarea = await crearTarea(u, await leerCuerpo(req, z.object(campos)));
    await registrar(u, "Asignó", "Tarea", { id: tarea.id, ref: tarea.titulo, detalle: `A ${tarea.asignado}${tarea.fechaLimite ? ` · plazo ${tarea.fechaLimite.toISOString().slice(0, 10)}` : ""}` });
    return Response.json({ ok: true, tarea }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const { id, ...d } = await leerCuerpo(req, z.object({ id: z.string().min(1).max(80), estado: z.string().max(20).optional(), nota: z.string().max(2000).nullable().optional(), ...campos }));
    const { antes, tarea } = await cambiarTarea(u, id, d);
    const accion = d.estado && d.estado !== antes.estado
      ? ({ EN_CURSO: "Empezó", HECHA: "Terminó", CANCELADA: "Canceló", PENDIENTE: "Reabrió" } as Record<string, string>)[d.estado] ?? "Cambió"
      : "Cambió";
    await registrar(u, accion, "Tarea", { id, ref: tarea.titulo, detalle: d.estado ? `${ESTADO_TAREA[antes.estado as EstadoTarea]} → ${ESTADO_TAREA[tarea.estado as EstadoTarea]}${tarea.nota ? ` · ${tarea.nota}` : ""}` : null });
    return Response.json({ ok: true, tarea });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const t = await borrarTarea(u, paramObligatorio(req, "id"));
    await registrar(u, "Borró", "Tarea", { id: t.id, ref: t.titulo });
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
