// /api/v1/personal/horarios — horarios del equipo por rol (con excepciones por persona). ADMIN y logística.
//  GET                                                                   → { bloques, personas }
//  POST   { rol? | usuarioId?, tipo, dias: [0-6], horaInicio, horaFin, tolerancia? } → { bloque }   (0 = domingo … 6 = sábado)
//  PATCH  { id, ...campos }                                              → { bloque }
//  PUT    { rol? | usuarioId?, marca: boolean }                          → si ese rol (o persona) marca asistencia
//  DELETE ?id=…                                                          → borra el horario
import { z } from "zod";
import { leerCuerpo, paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { registrar } from "@/lib/server/auditoria";
import { respuestaError } from "@/lib/server/inventario";
import { asegurarPersonal } from "@/lib/server/preparar-personal";
import { borrarBloque, cambiarBloque, crearBloque, fijarMarca, horariosDeEmpresa, personasDeEmpresa } from "@/lib/server/personal-equipo";
import { TIPO_HORARIO_META, type TipoHorario } from "@/lib/personal-meta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const campos = {
  rol: z.string().max(20).nullable().optional(),
  usuarioId: z.string().max(80).nullable().optional(),
  tipo: z.string().max(20),
  dias: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  horaInicio: z.string().max(5),
  horaFin: z.string().max(5),
  tolerancia: z.number().int().min(0).max(120).optional(),
};
const describir = (b: { tipo: string; horaInicio: string; horaFin: string; rol: string | null; usuarioId: string | null }) =>
  `${TIPO_HORARIO_META[b.tipo as TipoHorario]?.label ?? b.tipo} ${b.horaInicio}–${b.horaFin} · ${b.rol ? `rol ${b.rol}` : "por persona"}`;

export async function GET() {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    await asegurarPersonal();
    const [bloques, personas] = await Promise.all([horariosDeEmpresa(u.empresaId), personasDeEmpresa(u.empresaId)]);
    return Response.json({ ok: true, bloques, personas });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    await asegurarPersonal();
    const bloque = await crearBloque(u, await leerCuerpo(req, z.object(campos)));
    await registrar(u, "Creó", "Horario del equipo", { id: bloque.id, detalle: describir(bloque) });
    return Response.json({ ok: true, bloque }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    await asegurarPersonal();
    const { id, ...d } = await leerCuerpo(req, z.object({ id: z.string().min(1).max(80) }).extend(z.object(campos).partial().shape));
    const bloque = await cambiarBloque(u, id, d);
    await registrar(u, "Cambió", "Horario del equipo", { id, detalle: describir(bloque) });
    return Response.json({ ok: true, bloque });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PUT(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    await asegurarPersonal();
    const d = await leerCuerpo(req, z.object({ rol: z.string().max(20).nullable().optional(), usuarioId: z.string().max(80).nullable().optional(), marca: z.boolean() }));
    const bloque = await fijarMarca(u, d);
    await registrar(u, d.marca ? "Activó" : "Quitó", "Marcar asistencia", { id: bloque.id, detalle: d.rol ? `Rol ${d.rol}` : "Por persona" });
    return Response.json({ ok: true, bloque });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    await asegurarPersonal();
    const b = await borrarBloque(u, paramObligatorio(req, "id"));
    await registrar(u, "Borró", "Horario del equipo", { id: b.id, detalle: describir(b) });
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
