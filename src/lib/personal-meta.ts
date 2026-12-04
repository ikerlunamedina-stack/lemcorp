// Sección Personal: horarios del equipo por rol (con excepciones por persona) y asistencia.
// Funciones puras (sin base de datos): se usan en el servidor y en las pantallas.
import type { RolUsuario } from "@/lib/auth-shared";

export type TipoHorario = "JORNADA" | "DESPACHO" | "REFRIGERIO";
export const TIPOS_HORARIO: TipoHorario[] = ["JORNADA", "DESPACHO", "REFRIGERIO"];
export const TIPO_HORARIO_META: Record<TipoHorario, { label: string; desc: string }> = {
  JORNADA: { label: "Jornada", desc: "Hora de entrada y de salida: con ella se calcula la tardanza" },
  DESPACHO: { label: "Horario de despacho", desc: "Cuándo se aprueba y valida material que sale (transferencias y salidas)" },
  REFRIGERIO: { label: "Refrigerio", desc: "Pausa del día (solo informativo)" },
};

export type TipoMarca = "ENTRADA" | "SALIDA";

/** Roles a los que se les pone horario (el rol a medida usa el horario de su rol base). */
export const ROLES_HORARIO: RolUsuario[] = ["ALMACENERO", "SUPERVISOR", "TECNICO", "CONSULTA", "ADMIN"];

export const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** Orden de la semana para mostrar (lunes primero) */
export const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];

export const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Perú no cambia de hora en el año: UTC−5 fijo. */
const DESFASE_PERU_MS = -5 * 60 * 60 * 1000;

/** Fecha y hora en Perú: día (AAAA-MM-DD), día de la semana (0 = domingo) y minutos desde las 00:00. */
export function horaPeru(d: Date = new Date()) {
  const p = new Date(d.getTime() + DESFASE_PERU_MS);
  const dia = p.toISOString().slice(0, 10);
  return { dia, diaSemana: p.getUTCDay(), minutos: p.getUTCHours() * 60 + p.getUTCMinutes() };
}

/** Día AAAA-MM-DD de Perú → día de la semana (0 = domingo) */
export const diaSemanaDe = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();

export const aMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
export const aHora = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** "3 h 05 min" / "45 min" */
export function duracion(min: number) {
  const m = Math.max(0, Math.round(min));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
}

export interface BloqueHorario {
  id: string;
  rol: string | null;
  usuarioId: string | null;
  tipo: string;
  dias: number[];
  horaInicio: string;
  horaFin: string;
  tolerancia: number;
}

/**
 * Bloques de un tipo que le tocan a una persona en un día de la semana.
 * Si la persona tiene horarios PROPIOS de ese tipo (cualquier día), mandan los suyos; si no, los de su rol.
 */
export function bloquesDe(todos: BloqueHorario[], persona: { id: string; rol: string }, tipo: TipoHorario, diaSemana: number): BloqueHorario[] {
  const delTipo = todos.filter((b) => b.tipo === tipo);
  const propios = delTipo.filter((b) => b.usuarioId === persona.id);
  const fuente = propios.length ? propios : delTipo.filter((b) => !b.usuarioId && b.rol === persona.rol);
  return fuente.filter((b) => b.dias.includes(diaSemana)).sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
}

/** ¿La persona tiene horario de ese tipo en algún día? (para saber si se controla) */
export function tieneHorario(todos: BloqueHorario[], persona: { id: string; rol: string }, tipo: TipoHorario) {
  const delTipo = todos.filter((b) => b.tipo === tipo);
  return delTipo.some((b) => b.usuarioId === persona.id) || delTipo.some((b) => !b.usuarioId && b.rol === persona.rol);
}

/** Minutos de tardanza al marcar la entrada (0 si llegó a tiempo o dentro de la tolerancia; null si ese día no tiene jornada). */
export function minutosTarde(bloquesJornada: BloqueHorario[], minutosMarca: number): number | null {
  const primero = bloquesJornada[0];
  if (!primero) return null;
  const tarde = minutosMarca - aMinutos(primero.horaInicio);
  return tarde > primero.tolerancia ? tarde : 0;
}

// ─────────── Quién marca asistencia ───────────
// Se guarda en la misma tabla de horarios (sin tablas nuevas) como una fila de tipo "MARCA" por rol o por persona:
// dias = [1] → sí marca · dias = [] → no marca. Sin fila: marcan todos menos el administrador (pedido del dueño:
// el admin controla al personal, no marca). La fila de la persona manda sobre la de su rol.
export const TIPO_MARCA = "MARCA";
export const marcaPorDefecto = (rol: string) => rol !== "ADMIN";

/** Lo configurado para un rol (o null si sigue lo de por defecto). */
export function marcaDeRol(todos: BloqueHorario[], rol: string): boolean | null {
  const f = todos.find((b) => b.tipo === TIPO_MARCA && !b.usuarioId && b.rol === rol);
  return f ? f.dias.length > 0 : null;
}

/** ¿Esta persona debe marcar asistencia? */
export function debeMarcar(todos: BloqueHorario[], persona: { id: string; rol: string }): boolean {
  const propia = todos.find((b) => b.tipo === TIPO_MARCA && b.usuarioId === persona.id);
  if (propia) return propia.dias.length > 0;
  return marcaDeRol(todos, persona.rol) ?? marcaPorDefecto(persona.rol);
}

/** ¿Está dentro de alguno de los bloques? */
export const dentroDe = (bloques: BloqueHorario[], minutos: number) =>
  bloques.some((b) => minutos >= aMinutos(b.horaInicio) && minutos <= aMinutos(b.horaFin));

/** Texto "09:00–12:00 · 15:00–17:00" */
export const textoBloques = (bloques: BloqueHorario[]) => bloques.map((b) => `${b.horaInicio}–${b.horaFin}`).join(" · ");

/** Minutos trabajados en el día sumando cada par entrada → salida (si falta la última salida, cuenta hasta `hasta`). */
export function minutosTrabajados(marcas: { tipo: string; minutos: number }[], hasta?: number) {
  let total = 0, abierta: number | null = null;
  for (const m of [...marcas].sort((a, b) => a.minutos - b.minutos)) {
    if (m.tipo === "ENTRADA") abierta ??= m.minutos;
    else if (abierta !== null) { total += m.minutos - abierta; abierta = null; }
  }
  if (abierta !== null && hasta !== undefined && hasta > abierta) total += hasta - abierta;
  return total;
}

/** Enlace a Google Maps con el punto donde marcó */
export const enlaceMapa = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

// ─────────── Tareas ───────────

export type EstadoTarea = "PENDIENTE" | "EN_CURSO" | "HECHA" | "CANCELADA";
export type PrioridadTarea = "BAJA" | "MEDIA" | "ALTA";
export const ESTADO_TAREA: Record<EstadoTarea, string> = { PENDIENTE: "Pendiente", EN_CURSO: "En curso", HECHA: "Hecha", CANCELADA: "Cancelada" };
export const PRIORIDAD_TAREA: Record<PrioridadTarea, string> = { BAJA: "Baja", MEDIA: "Media", ALTA: "Alta" };

/** Situación del plazo de una tarea abierta: vencida, vence hoy, vence pronto (≤ 2 días) o a tiempo. */
export function plazoTarea(fechaLimite: string | Date | null, estado: string, ahora = new Date()) {
  if (!fechaLimite || estado === "HECHA" || estado === "CANCELADA") return null;
  const limite = new Date(fechaLimite);
  const diaLimite = horaPeru(limite).dia, hoy = horaPeru(ahora).dia;
  const dias = Math.round((Date.parse(`${diaLimite}T12:00:00Z`) - Date.parse(`${hoy}T12:00:00Z`)) / 86_400_000);
  if (limite.getTime() < ahora.getTime()) return { tipo: "VENCIDA" as const, dias, texto: dias < 0 ? `Venció hace ${-dias} día${dias === -1 ? "" : "s"}` : "Venció hoy" };
  if (dias === 0) return { tipo: "HOY" as const, dias, texto: "Vence hoy" };
  if (dias <= 2) return { tipo: "PRONTO" as const, dias, texto: dias === 1 ? "Vence mañana" : `Vence en ${dias} días` };
  return { tipo: "A_TIEMPO" as const, dias, texto: `Vence en ${dias} días` };
}

// ─────────── Justificaciones ───────────

export type TipoJustificacion = "TARDANZA" | "FALTA" | "SALIDA_TEMPRANA" | "OLVIDO_MARCA" | "OTRO";
export const TIPO_JUSTIFICACION: Record<TipoJustificacion, string> = {
  TARDANZA: "Tardanza", FALTA: "Falta", SALIDA_TEMPRANA: "Salida temprana", OLVIDO_MARCA: "Olvidé marcar", OTRO: "Otro",
};
export type EstadoJustificacion = "PENDIENTE" | "APROBADA" | "RECHAZADA";
export const ESTADO_JUSTIFICACION: Record<EstadoJustificacion, string> = { PENDIENTE: "Por revisar", APROBADA: "Aprobada", RECHAZADA: "Rechazada" };
