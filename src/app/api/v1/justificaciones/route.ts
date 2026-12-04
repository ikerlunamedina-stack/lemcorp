// /api/v1/justificaciones — justificar tardanzas, faltas o salidas tempranas (sección Personal).
// Cualquier usuario envía y ve las suyas; el ADMIN y logística ven todas, las aprueban o rechazan y registran para otros.
//  GET ?todas=1&estado=PENDIENTE                       → { justificaciones, personas? }
//  POST   { dia: AAAA-MM-DD, tipo, motivo, usuarioId? } → { justificacion }  (usuarioId de otro = logística, queda aprobada)
//  PATCH  { id, estado: APROBADA|RECHAZADA|PENDIENTE, respuesta? } → { justificacion }  (solo logística)
//  DELETE ?id=…                                        → retirar (la propia, mientras no se revisa; o logística)
import { z } from "zod";
import { leerCuerpo, paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { registrar } from "@/lib/server/auditoria";
import { respuestaError } from "@/lib/server/inventario";
import { asegurarPersonal } from "@/lib/server/preparar-personal";
import { personasDeEmpresa } from "@/lib/server/personal-equipo";
import {
  crearJustificacion, esLogisticaPersonal, listarJustificaciones, retirarJustificacion, revisarJustificacion,
} from "@/lib/server/tareas-justificaciones";
import { TIPO_JUSTIFICACION, type TipoJustificacion } from "@/lib/personal-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ref = (j: { tipo: string; dia: string }) => `${TIPO_JUSTIFICACION[j.tipo as TipoJustificacion] ?? j.tipo} del ${j.dia}`;

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const q = new URL(req.url).searchParams;
    const todas = q.get("todas") === "1" && esLogisticaPersonal(u);
    const [justificaciones, personas] = await Promise.all([
      listarJustificaciones(u, { todas, estado: q.get("estado") }),
      todas ? personasDeEmpresa(u.empresaId) : Promise.resolve(undefined),
    ]);
    return Response.json({ ok: true, justificaciones, ...(personas ? { personas } : {}) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const d = await leerCuerpo(req, z.object({ dia: z.string().max(10), tipo: z.string().max(20), motivo: z.string().max(2000), usuarioId: z.string().max(80).nullable().optional() }));
    const j = await crearJustificacion(u, d);
    await registrar(u, j.estado === "APROBADA" ? "Registró" : "Envió", "Justificación", { id: j.id, ref: ref(j), detalle: `${j.persona}: ${j.motivo}` });
    return Response.json({ ok: true, justificacion: j }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const d = await leerCuerpo(req, z.object({ id: z.string().min(1).max(80), estado: z.enum(["APROBADA", "RECHAZADA", "PENDIENTE"]), respuesta: z.string().max(1000).nullable().optional() }));
    const j = await revisarJustificacion(u, d.id, d.estado, d.respuesta);
    await registrar(u, d.estado === "APROBADA" ? "Aprobó" : d.estado === "RECHAZADA" ? "Rechazó" : "Volvió a revisar", "Justificación", { id: j.id, ref: ref(j), detalle: j.respuesta });
    return Response.json({ ok: true, justificacion: j });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const j = await retirarJustificacion(u, paramObligatorio(req, "id"));
    await registrar(u, "Borró", "Justificación", { id: j.id, ref: ref(j) });
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
