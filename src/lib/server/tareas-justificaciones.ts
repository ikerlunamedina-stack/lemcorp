// Sección Personal: tareas con plazo y justificaciones de asistencia.
// TAREAS: el ADMIN / logística las crea y asigna a una persona de su empresa (con plazo y prioridad); la persona las ve en
//   Tareas, las empieza y las marca hechas con una nota. Quien no es logística solo ve y mueve las suyas.
// JUSTIFICACIONES: cada persona justifica una tardanza / falta / salida temprana de un día (hasta 30 días atrás);
//   el ADMIN / logística la aprueba o rechaza con una respuesta. Si logística la registra para otro, queda aprobada.
// Todo filtra por empresa.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";
import { asegurarPersonal } from "@/lib/server/preparar-personal";
import {
  ESTADO_TAREA, PRIORIDAD_TAREA, TIPO_JUSTIFICACION, horaPeru, type EstadoTarea, type PrioridadTarea, type TipoJustificacion,
} from "@/lib/personal-meta";

type Quien = Pick<UsuarioSesion, "id" | "empresaId" | "rol" | "nombre">;
export const esLogisticaPersonal = (u: Pick<UsuarioSesion, "rol">) => u.rol === "ADMIN" || u.rol === "SUPERVISOR";
const limpiar = (s: string | null | undefined, max: number) => (s ?? "").replace(/\r/g, "").trim().slice(0, max);

async function exigirPersona(empresaId: string, id: string) {
  const p = await db.usuario.findFirst({ where: { id, empresaId, activo: true }, select: { id: true, nombre: true } });
  if (!p) throw new ErrorNegocio("Persona no encontrada", 404);
  return p;
}

/** Nombres de las personas (activas o no) de la empresa, para mostrar en las listas. */
async function nombres(empresaId: string, ids: string[]) {
  const us = await db.usuario.findMany({ where: { empresaId, id: { in: [...new Set(ids)] } }, select: { id: true, nombre: true, rol: true } });
  return new Map(us.map((x) => [x.id, x]));
}

// ─────────── Tareas ───────────

const MAX_TAREAS_ABIERTAS = 2000;

export interface DatosTarea { titulo?: string; descripcion?: string | null; asignadoId?: string; prioridad?: string; fechaLimite?: string | null }

function fechaLimiteDe(txt: string | null | undefined): Date | null {
  if (!txt) return null;
  // "AAAA-MM-DD" = fin de ese día en Perú; también se acepta fecha y hora completas
  const d = /^\d{4}-\d{2}-\d{2}$/.test(txt) ? new Date(`${txt}T23:59:00-05:00`) : new Date(txt);
  if (Number.isNaN(d.getTime())) throw new ErrorNegocio("Fecha límite no válida");
  return d;
}

/** Las tareas que ve la persona: logística ve todas las de la empresa (o las de una persona); los demás, solo las suyas. */
export async function listarTareas(u: Quien, f: { todas?: boolean; asignadoId?: string | null; cerradasDias?: number }) {
  const verTodas = esLogisticaPersonal(u) && f.todas;
  const desdeCerradas = new Date(Date.now() - (f.cerradasDias ?? 30) * 86_400_000);
  const tareas = await db.tarea.findMany({
    where: {
      empresaId: u.empresaId,
      ...(verTodas ? (f.asignadoId ? { asignadoId: f.asignadoId } : {}) : { asignadoId: u.id }),
      OR: [{ estado: { in: ["PENDIENTE", "EN_CURSO"] } }, { updatedAt: { gte: desdeCerradas } }],
    },
    orderBy: [{ fechaLimite: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
    take: 1000,
  });
  const quien = await nombres(u.empresaId, tareas.map((t) => t.asignadoId));
  return tareas.map((t) => ({ ...t, asignado: quien.get(t.asignadoId)?.nombre ?? "Usuario desactivado", asignadoRol: quien.get(t.asignadoId)?.rol ?? null }));
}

export async function crearTarea(u: Quien, d: DatosTarea) {
  if (!esLogisticaPersonal(u)) throw new ErrorNegocio("Solo el administrador o logística asignan tareas", 403);
  const titulo = limpiar(d.titulo, 160);
  if (!titulo) throw new ErrorNegocio("Escribe la tarea");
  if (!d.asignadoId) throw new ErrorNegocio("Elige a quién se la asignas");
  const persona = await exigirPersona(u.empresaId, d.asignadoId);
  const prioridad = (d.prioridad && d.prioridad in PRIORIDAD_TAREA ? d.prioridad : "MEDIA") as PrioridadTarea;
  if ((await db.tarea.count({ where: { empresaId: u.empresaId, estado: { in: ["PENDIENTE", "EN_CURSO"] } } })) >= MAX_TAREAS_ABIERTAS) {
    throw new ErrorNegocio("Hay demasiadas tareas abiertas: cierra algunas");
  }
  const t = await db.tarea.create({
    data: {
      empresaId: u.empresaId, titulo, descripcion: limpiar(d.descripcion, 2000) || null, asignadoId: persona.id,
      creadoPorId: u.id, creadoPor: u.nombre, prioridad, fechaLimite: fechaLimiteDe(d.fechaLimite),
    },
  });
  return { ...t, asignado: persona.nombre };
}

/**
 * Cambia una tarea.
 * - La persona asignada: empezar (EN_CURSO), marcar hecha (HECHA, con nota) o volver a pendiente.
 * - Logística: además edita título, descripción, persona, prioridad y plazo, y cancela o reabre (no empieza ni termina
 *   tareas de otros: solo ve cómo avanzan).
 */
export async function cambiarTarea(u: Quien, id: string, d: DatosTarea & { estado?: string; nota?: string | null }) {
  const t = await db.tarea.findFirst({ where: { id, empresaId: u.empresaId } });
  if (!t) throw new ErrorNegocio("Tarea no encontrada", 404);
  const logistica = esLogisticaPersonal(u);
  if (!logistica && t.asignadoId !== u.id) throw new ErrorNegocio("Solo puedes cambiar tus tareas", 403);

  const data: Record<string, unknown> = {};
  const editaCampos = d.titulo !== undefined || d.descripcion !== undefined || d.asignadoId !== undefined || d.prioridad !== undefined || d.fechaLimite !== undefined;
  if (editaCampos) {
    if (!logistica) throw new ErrorNegocio("Solo el administrador o logística editan la tarea", 403);
    if (d.titulo !== undefined) { const x = limpiar(d.titulo, 160); if (!x) throw new ErrorNegocio("Escribe la tarea"); data.titulo = x; }
    if (d.descripcion !== undefined) data.descripcion = limpiar(d.descripcion, 2000) || null;
    if (d.asignadoId !== undefined) data.asignadoId = (await exigirPersona(u.empresaId, d.asignadoId)).id;
    if (d.prioridad !== undefined) { if (!(d.prioridad in PRIORIDAD_TAREA)) throw new ErrorNegocio("Prioridad no válida"); data.prioridad = d.prioridad; }
    if (d.fechaLimite !== undefined) data.fechaLimite = fechaLimiteDe(d.fechaLimite);
  }
  if (d.estado !== undefined) {
    if (!(d.estado in ESTADO_TAREA)) throw new ErrorNegocio("Estado no válido");
    const nuevo = d.estado as EstadoTarea;
    if (nuevo === "CANCELADA" && !logistica) throw new ErrorNegocio("Solo el administrador o logística cancelan tareas", 403);
    // Empezar y terminar lo hace SOLO quien tiene la tarea; logística sigue el avance (y puede cancelar o reabrir)
    if ((nuevo === "EN_CURSO" || nuevo === "HECHA") && t.asignadoId !== u.id) throw new ErrorNegocio("Solo la persona asignada puede empezarla o marcarla hecha", 403);
    if ((t.estado === "HECHA" || t.estado === "CANCELADA") && !logistica) throw new ErrorNegocio("La tarea ya está cerrada: pide a logística que la reabra", 403);
    data.estado = nuevo;
    if (nuevo === "EN_CURSO" && !t.iniciadaEn) data.iniciadaEn = new Date();
    if (nuevo === "HECHA" || nuevo === "CANCELADA") data.terminadaEn = new Date();
    if (nuevo === "PENDIENTE" || nuevo === "EN_CURSO") data.terminadaEn = null;
  }
  if (d.nota !== undefined) data.nota = limpiar(d.nota, 1000) || null;
  if (!Object.keys(data).length) throw new ErrorNegocio("No hay cambios");
  const r = await db.tarea.update({ where: { id }, data });
  return { antes: t, tarea: r };
}

export async function borrarTarea(u: Quien, id: string) {
  if (!esLogisticaPersonal(u)) throw new ErrorNegocio("Solo el administrador o logística borran tareas", 403);
  const t = await db.tarea.findFirst({ where: { id, empresaId: u.empresaId } });
  if (!t) throw new ErrorNegocio("Tarea no encontrada", 404);
  await db.tarea.delete({ where: { id } });
  return t;
}

// ─────────── Justificaciones ───────────

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const DIAS_ATRAS = 30;

export interface DatosJustificacion { dia: string; tipo: string; motivo: string; usuarioId?: string | null }

export async function listarJustificaciones(u: Quien, f: { todas?: boolean; estado?: string | null; dias?: number }) {
  const verTodas = esLogisticaPersonal(u) && f.todas;
  const desde = new Date(Date.now() - (f.dias ?? 90) * 86_400_000);
  const js = await db.justificacion.findMany({
    where: {
      empresaId: u.empresaId,
      ...(verTodas ? {} : { usuarioId: u.id }),
      ...(f.estado ? { estado: f.estado } : {}),
      OR: [{ estado: "PENDIENTE" }, { createdAt: { gte: desde } }],
    },
    orderBy: [{ createdAt: "desc" }],
    take: 1000,
  });
  const quien = await nombres(u.empresaId, js.map((j) => j.usuarioId));
  return js.map((j) => ({ ...j, persona: quien.get(j.usuarioId)?.nombre ?? "Usuario desactivado", personaRol: quien.get(j.usuarioId)?.rol ?? null }));
}

export async function crearJustificacion(u: Quien, d: DatosJustificacion) {
  const paraOtro = !!d.usuarioId && d.usuarioId !== u.id;
  if (paraOtro && !esLogisticaPersonal(u)) throw new ErrorNegocio("Solo puedes justificar tus propios días", 403);
  const persona = paraOtro ? await exigirPersona(u.empresaId, d.usuarioId!) : { id: u.id, nombre: u.nombre };
  if (!DIA.test(d.dia)) throw new ErrorNegocio("Elige el día");
  const hoy = horaPeru().dia;
  if (d.dia > hoy) throw new ErrorNegocio("No se justifica un día que aún no llega");
  if (!paraOtro && Date.parse(`${hoy}T12:00:00Z`) - Date.parse(`${d.dia}T12:00:00Z`) > DIAS_ATRAS * 86_400_000) {
    throw new ErrorNegocio(`Solo puedes justificar los últimos ${DIAS_ATRAS} días: pide a logística que la registre`);
  }
  if (!(d.tipo in TIPO_JUSTIFICACION)) throw new ErrorNegocio("Tipo no válido");
  const motivo = limpiar(d.motivo, 1000);
  if (motivo.length < 5) throw new ErrorNegocio("Explica el motivo (al menos unas palabras)");
  const repetida = await db.justificacion.findFirst({ where: { empresaId: u.empresaId, usuarioId: persona.id, dia: d.dia, tipo: d.tipo, estado: { in: ["PENDIENTE", "APROBADA"] } }, select: { id: true } });
  if (repetida) throw new ErrorNegocio("Ese día ya tiene una justificación de ese tipo");
  // Registrada por logística para otra persona: queda aprobada
  const aprobada = paraOtro;
  const j = await db.justificacion.create({
    data: {
      empresaId: u.empresaId, usuarioId: persona.id, dia: d.dia, tipo: d.tipo as TipoJustificacion, motivo,
      estado: aprobada ? "APROBADA" : "PENDIENTE",
      ...(aprobada ? { revisadoPorId: u.id, revisadoPor: u.nombre, revisadoEn: new Date(), respuesta: "Registrada por logística" } : {}),
    },
  });
  return { ...j, persona: persona.nombre };
}

/** Aprobar o rechazar (logística). Se puede cambiar la decisión después; queda quién y cuándo. */
export async function revisarJustificacion(u: Quien, id: string, estado: "APROBADA" | "RECHAZADA" | "PENDIENTE", respuesta?: string | null) {
  if (!esLogisticaPersonal(u)) throw new ErrorNegocio("Solo el administrador o logística revisan justificaciones", 403);
  const j = await db.justificacion.findFirst({ where: { id, empresaId: u.empresaId } });
  if (!j) throw new ErrorNegocio("Justificación no encontrada", 404);
  if (j.usuarioId === u.id && u.rol !== "ADMIN") throw new ErrorNegocio("Tu justificación la revisa otra persona", 403);
  const texto = limpiar(respuesta, 500) || null;
  if (estado === "RECHAZADA" && !texto) throw new ErrorNegocio("Escribe por qué la rechazas");
  return db.justificacion.update({
    where: { id },
    data: estado === "PENDIENTE"
      ? { estado, revisadoPorId: null, revisadoPor: null, revisadoEn: null, respuesta: null }
      : { estado, revisadoPorId: u.id, revisadoPor: u.nombre, revisadoEn: new Date(), respuesta: texto },
  });
}

/** La persona puede retirar su justificación mientras nadie la revisó. */
export async function retirarJustificacion(u: Quien, id: string) {
  const j = await db.justificacion.findFirst({ where: { id, empresaId: u.empresaId } });
  if (!j) throw new ErrorNegocio("Justificación no encontrada", 404);
  const logistica = esLogisticaPersonal(u);
  if (!logistica && (j.usuarioId !== u.id || j.estado !== "PENDIENTE")) throw new ErrorNegocio("Solo puedes retirar tus justificaciones que aún no se revisan", 403);
  await db.justificacion.delete({ where: { id } });
  return j;
}

/** Justificaciones aprobadas del periodo por persona y día (para marcar "Justificada" en la asistencia del equipo). */
export async function justificadasEntre(empresaId: string, desde: string, hasta: string) {
  try {
    const js = await db.justificacion.findMany({ where: { empresaId, dia: { gte: desde, lte: hasta } }, select: { usuarioId: true, dia: true, tipo: true, estado: true } });
    const m = new Map<string, { tipo: string; estado: string }[]>();
    for (const j of js) m.set(`${j.usuarioId}|${j.dia}`, [...(m.get(`${j.usuarioId}|${j.dia}`) ?? []), { tipo: j.tipo, estado: j.estado }]);
    return m;
  } catch {
    return new Map<string, { tipo: string; estado: string }[]>();
  }
}

// ─────────── Para la campana ───────────

/** Avisos de Personal: tareas propias abiertas (y vencidas) y, para logística, justificaciones por revisar y tareas vencidas del equipo. */
export async function contarPendientesPersonal(u: Pick<UsuarioSesion, "id" | "empresaId" | "rol">) {
  try {
    if (!(await asegurarPersonal())) return { mias: 0, miasVencidas: 0, porRevisar: 0, vencidasEquipo: 0 };
    const ahora = new Date();
    const [mias, miasVencidas, porRevisar, vencidasEquipo] = await Promise.all([
      db.tarea.count({ where: { empresaId: u.empresaId, asignadoId: u.id, estado: { in: ["PENDIENTE", "EN_CURSO"] } } }),
      db.tarea.count({ where: { empresaId: u.empresaId, asignadoId: u.id, estado: { in: ["PENDIENTE", "EN_CURSO"] }, fechaLimite: { lt: ahora } } }),
      esLogisticaPersonal(u) ? db.justificacion.count({ where: { empresaId: u.empresaId, estado: "PENDIENTE", usuarioId: { not: u.id } } }) : 0,
      esLogisticaPersonal(u) ? db.tarea.count({ where: { empresaId: u.empresaId, estado: { in: ["PENDIENTE", "EN_CURSO"] }, fechaLimite: { lt: ahora }, asignadoId: { not: u.id } } }) : 0,
    ]);
    return { mias, miasVencidas, porRevisar, vencidasEquipo };
  } catch {
    // Las tablas aún no existen: la campana sigue con lo demás
    return { mias: 0, miasVencidas: 0, porRevisar: 0, vencidasEquipo: 0 };
  }
}
