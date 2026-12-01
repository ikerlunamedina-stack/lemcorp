// /api/v1/mi-horario — horario personal de la semana (cada usuario solo ve y cambia el suyo; también el técnico).
// Las actividades con alarma suenan en el equipo del usuario a la hora de inicio (notification-stack.tsx).
//  GET                                                    → { actividades } (por hora)
//  POST   { titulo, dias: [0-6], horaInicio, horaFin?, alarma? } → { actividad }   (0 = domingo … 6 = sábado)
//  PATCH  { id, ...campos }                               → { actividad }
//  DELETE ?id=…                                           → borra la actividad
import { z } from "zod";
import { leerCuerpo, paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { borrarActividad, cambiarActividad, crearActividad, listarActividades } from "@/lib/server/personal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const campos = {
  titulo: z.string().max(200),
  dias: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  horaInicio: z.string().max(5),
  horaFin: z.string().max(5).nullable().optional(),
  alarma: z.boolean().optional(),
};

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, actividades: await listarActividades(u) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const d = await leerCuerpo(req, z.object(campos));
    return Response.json({ ok: true, actividad: await crearActividad(u, d) }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario();
    const { id, ...d } = await leerCuerpo(req, z.object({ id: z.string().min(1).max(80) }).extend(z.object(campos).partial().shape));
    return Response.json({ ok: true, actividad: await cambiarActividad(u, id, d) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requerirUsuario();
    await borrarActividad(u, paramObligatorio(req, "id"));
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
