// Datos personales de cada usuario: su bloc de notas y su horario de la semana (con alarma en su equipo).
// Los ve y los cambia SOLO el propio usuario: todas las consultas filtran por su usuarioId y su empresa.
// Pensado sobre todo para el técnico en su celular (pantalla /tecnico), pero sirve para cualquier rol.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

const MAX_NOTAS = 200;
const MAX_TEXTO = 2000;
const MAX_ACTIVIDADES = 60;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

type Quien = Pick<UsuarioSesion, "id" | "empresaId">;
const deUsuario = (u: Quien) => ({ usuarioId: u.id, empresaId: u.empresaId });

// ─────────── Bloc de notas ───────────

const CAMPOS_NOTA = { id: true, texto: true, fijada: true, createdAt: true, updatedAt: true } as const;

function textoNota(t: string) {
  const x = t.replace(/\r/g, "").trim();
  if (!x) throw new ErrorNegocio("Escribe algo en la nota");
  if (x.length > MAX_TEXTO) throw new ErrorNegocio(`La nota puede tener hasta ${MAX_TEXTO.toLocaleString("es-PE")} caracteres`);
  return x;
}

async function exigirNota(u: Quien, id: string) {
  const n = await db.notaPersonal.findFirst({ where: { id, ...deUsuario(u) }, select: { id: true } });
  if (!n) throw new ErrorNegocio("Nota no encontrada", 404);
}

/** Fijadas primero; luego la más reciente. */
export function listarNotas(u: Quien) {
  return db.notaPersonal.findMany({ where: deUsuario(u), orderBy: [{ fijada: "desc" }, { updatedAt: "desc" }], select: CAMPOS_NOTA });
}

export async function crearNota(u: Quien, texto: string) {
  const limpio = textoNota(texto);
  if ((await db.notaPersonal.count({ where: deUsuario(u) })) >= MAX_NOTAS) throw new ErrorNegocio(`Tienes ${MAX_NOTAS} notas: borra alguna para agregar otra`);
  return db.notaPersonal.create({ data: { ...deUsuario(u), texto: limpio }, select: CAMPOS_NOTA });
}

export async function cambiarNota(u: Quien, id: string, d: { texto?: string; fijada?: boolean }) {
  await exigirNota(u, id);
  return db.notaPersonal.update({
    where: { id },
    data: { ...(d.texto !== undefined ? { texto: textoNota(d.texto) } : {}), ...(d.fijada !== undefined ? { fijada: d.fijada } : {}) },
    select: CAMPOS_NOTA,
  });
}

export async function borrarNota(u: Quien, id: string) {
  await exigirNota(u, id);
  await db.notaPersonal.delete({ where: { id } });
}

// ─────────── Horario de la semana ───────────

export interface DatosActividad { titulo: string; dias: number[]; horaInicio: string; horaFin?: string | null; alarma?: boolean }

const CAMPOS_ACTIVIDAD = { id: true, titulo: true, dias: true, horaInicio: true, horaFin: true, alarma: true } as const;

function validarActividad(d: DatosActividad) {
  const titulo = d.titulo.replace(/\s+/g, " ").trim();
  if (!titulo) throw new ErrorNegocio("Escribe la actividad");
  if (titulo.length > 120) throw new ErrorNegocio("La actividad puede tener hasta 120 caracteres");
  const dias = [...new Set(d.dias)].filter((x) => Number.isInteger(x) && x >= 0 && x <= 6).sort((a, b) => a - b);
  if (!dias.length) throw new ErrorNegocio("Elige al menos un día");
  if (!HORA.test(d.horaInicio)) throw new ErrorNegocio("Hora de inicio no válida");
  const horaFin = d.horaFin?.trim() || null;
  if (horaFin && !HORA.test(horaFin)) throw new ErrorNegocio("Hora de fin no válida");
  if (horaFin && horaFin <= d.horaInicio) throw new ErrorNegocio("La hora de fin debe ser después de la de inicio");
  return { titulo, dias, horaInicio: d.horaInicio, horaFin, alarma: d.alarma ?? true };
}

async function exigirActividad(u: Quien, id: string) {
  const a = await db.actividadPersonal.findFirst({ where: { id, ...deUsuario(u) }, select: CAMPOS_ACTIVIDAD });
  if (!a) throw new ErrorNegocio("Actividad no encontrada", 404);
  return a;
}

/** Por hora de inicio (el orden del día). */
export function listarActividades(u: Quien) {
  return db.actividadPersonal.findMany({ where: deUsuario(u), orderBy: [{ horaInicio: "asc" }, { createdAt: "asc" }], select: CAMPOS_ACTIVIDAD });
}

export async function crearActividad(u: Quien, d: DatosActividad) {
  const datos = validarActividad(d);
  if ((await db.actividadPersonal.count({ where: deUsuario(u) })) >= MAX_ACTIVIDADES) throw new ErrorNegocio(`Tu horario ya tiene ${MAX_ACTIVIDADES} actividades: borra alguna`);
  return db.actividadPersonal.create({ data: { ...deUsuario(u), ...datos }, select: CAMPOS_ACTIVIDAD });
}

export async function cambiarActividad(u: Quien, id: string, d: Partial<DatosActividad>) {
  const actual = await exigirActividad(u, id);
  const datos = validarActividad({ ...actual, ...d });
  return db.actividadPersonal.update({ where: { id }, data: datos, select: CAMPOS_ACTIVIDAD });
}

export async function borrarActividad(u: Quien, id: string) {
  await exigirActividad(u, id);
  await db.actividadPersonal.delete({ where: { id } });
}
