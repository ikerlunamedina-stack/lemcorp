// Sección Personal: horarios del equipo (por rol, con excepciones por persona) y asistencia (entrada / salida con ubicación).
// - Cualquier usuario (también el técnico) marca SU asistencia y ve SU horario y SUS marcas.
// - El ADMIN y logística (SUPERVISOR) arman los horarios y ven la asistencia de todo el equipo.
// - Despacho fuera de horario: se deja hacer, pero se avisa y queda anotado en el historial (`avisoDespacho`).
// Todo filtra por empresa. Horas en hora de Perú (UTC−5).
import type { RolUsuario, UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";
import { justificadasEntre } from "@/lib/server/tareas-justificaciones";
import {
  HORA_VALIDA, ROLES_HORARIO, TIPOS_HORARIO, TIPO_MARCA, debeMarcar, aMinutos, bloquesDe, dentroDe, diaSemanaDe, horaPeru, minutosTarde, minutosTrabajados,
  textoBloques, tieneHorario, type BloqueHorario, type TipoHorario, type TipoMarca,
} from "@/lib/personal-meta";

type Quien = Pick<UsuarioSesion, "id" | "empresaId" | "rol">;
const esLogistica = (u: Pick<UsuarioSesion, "rol">) => u.rol === "ADMIN" || u.rol === "SUPERVISOR";
const exigirLogistica = (u: Pick<UsuarioSesion, "rol">) => {
  if (!esLogistica(u)) throw new ErrorNegocio("Solo el administrador o logística manejan los horarios y la asistencia del equipo", 403);
};

const CAMPOS_BLOQUE = { id: true, rol: true, usuarioId: true, tipo: true, dias: true, horaInicio: true, horaFin: true, tolerancia: true } as const;
const MAX_BLOQUES = 300;
/** Para no confundir con un usuario de prueba (QA sin fila en la base) */
const esUsuarioReal = (id: string) => !id.startsWith("qa");

export const horariosDeEmpresa = (empresaId: string): Promise<BloqueHorario[]> =>
  db.horarioEquipo.findMany({ where: { empresaId }, select: CAMPOS_BLOQUE, orderBy: [{ tipo: "asc" }, { horaInicio: "asc" }] });

// ─────────── Horarios (ADMIN / logística) ───────────

export interface DatosBloque {
  rol?: string | null;
  usuarioId?: string | null;
  tipo: string;
  dias: number[];
  horaInicio: string;
  horaFin: string;
  tolerancia?: number;
}

async function validarBloque(empresaId: string, d: DatosBloque) {
  if (!TIPOS_HORARIO.includes(d.tipo as TipoHorario)) throw new ErrorNegocio("Tipo de horario no válido");
  const usuarioId = d.usuarioId?.trim() || null;
  const rol = usuarioId ? null : d.rol?.trim() || null;
  if (!usuarioId && !rol) throw new ErrorNegocio("Elige un rol o una persona");
  if (rol && !ROLES_HORARIO.includes(rol as RolUsuario)) throw new ErrorNegocio("Rol no válido");
  if (usuarioId) {
    const existe = await db.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { id: true } });
    if (!existe) throw new ErrorNegocio("Persona no encontrada", 404);
  }
  const dias = [...new Set(d.dias)].filter((x) => Number.isInteger(x) && x >= 0 && x <= 6).sort((a, b) => a - b);
  if (!dias.length) throw new ErrorNegocio("Elige al menos un día");
  if (!HORA_VALIDA.test(d.horaInicio) || !HORA_VALIDA.test(d.horaFin)) throw new ErrorNegocio("Hora no válida (usa HH:MM)");
  if (d.horaFin <= d.horaInicio) throw new ErrorNegocio("La hora de fin debe ser después de la de inicio");
  const tolerancia = Math.min(120, Math.max(0, Math.round(d.tolerancia ?? 5)));
  return { rol, usuarioId, tipo: d.tipo, dias, horaInicio: d.horaInicio, horaFin: d.horaFin, tolerancia };
}

export async function crearBloque(u: Quien, d: DatosBloque) {
  exigirLogistica(u);
  const datos = await validarBloque(u.empresaId, d);
  if ((await db.horarioEquipo.count({ where: { empresaId: u.empresaId } })) >= MAX_BLOQUES) throw new ErrorNegocio("Hay demasiados horarios: borra alguno");
  return db.horarioEquipo.create({ data: { ...datos, empresaId: u.empresaId }, select: CAMPOS_BLOQUE });
}

async function exigirBloque(empresaId: string, id: string) {
  const b = await db.horarioEquipo.findFirst({ where: { id, empresaId }, select: CAMPOS_BLOQUE });
  if (!b) throw new ErrorNegocio("Horario no encontrado", 404);
  return b;
}

export async function cambiarBloque(u: Quien, id: string, d: Partial<DatosBloque>) {
  exigirLogistica(u);
  const actual = await exigirBloque(u.empresaId, id);
  const datos = await validarBloque(u.empresaId, { ...actual, ...d });
  return db.horarioEquipo.update({ where: { id }, data: datos, select: CAMPOS_BLOQUE });
}

/** Decide si un rol (o una persona) marca asistencia. Sin tablas nuevas: una fila "MARCA" en los horarios. */
export async function fijarMarca(u: Quien, d: { rol?: string | null; usuarioId?: string | null; marca: boolean }) {
  exigirLogistica(u);
  const usuarioId = d.usuarioId?.trim() || null;
  const rol = usuarioId ? null : d.rol?.trim() || null;
  if (!usuarioId && !rol) throw new ErrorNegocio("Elige un rol o una persona");
  if (rol && !ROLES_HORARIO.includes(rol as RolUsuario)) throw new ErrorNegocio("Rol no válido");
  if (usuarioId && !(await db.usuario.findFirst({ where: { id: usuarioId, empresaId: u.empresaId }, select: { id: true } }))) {
    throw new ErrorNegocio("Persona no encontrada", 404);
  }
  const donde = { empresaId: u.empresaId, tipo: TIPO_MARCA, ...(usuarioId ? { usuarioId } : { rol, usuarioId: null }) };
  const dias = d.marca ? [1] : [];
  const actual = await db.horarioEquipo.findFirst({ where: donde, select: { id: true } });
  if (actual) return db.horarioEquipo.update({ where: { id: actual.id }, data: { dias }, select: CAMPOS_BLOQUE });
  return db.horarioEquipo.create({ data: { ...donde, dias, horaInicio: "00:00", horaFin: "23:59", tolerancia: 0 }, select: CAMPOS_BLOQUE });
}

export async function borrarBloque(u: Quien, id: string) {
  exigirLogistica(u);
  const b = await exigirBloque(u.empresaId, id);
  await db.horarioEquipo.delete({ where: { id } });
  return b;
}

/** Personas activas de la empresa (para elegir excepciones y para el reporte). */
export function personasDeEmpresa(empresaId: string) {
  return db.usuario.findMany({
    where: { empresaId, activo: true },
    select: { id: true, nombre: true, usuario: true, rol: true, almacen: { select: { nombre: true } }, rolEmpresa: { select: { nombre: true } } },
    orderBy: { nombre: "asc" },
  });
}

// ─────────── Mi asistencia (cualquier usuario) ───────────

const CAMPOS_MARCA = { id: true, tipo: true, fecha: true, dia: true, lat: true, lng: true, precision: true, minutosTarde: true } as const;

/** Lo que ve cada persona: su horario de hoy y de la semana, sus marcas de hoy y de los últimos días, y qué le toca marcar. */
export async function miAsistencia(u: Quien) {
  const ahora = horaPeru();
  const hace = new Date(Date.now() - 14 * 86_400_000);
  const [bloques, marcas] = await Promise.all([
    horariosDeEmpresa(u.empresaId),
    db.asistencia.findMany({ where: { usuarioId: u.id, empresaId: u.empresaId, fecha: { gte: hace } }, select: CAMPOS_MARCA, orderBy: { fecha: "desc" } }),
  ]);
  const persona = { id: u.id, rol: u.rol };
  const hoy = marcas.filter((m) => m.dia === ahora.dia);
  const ultima = hoy[0];
  const semana = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    diaSemana: d,
    jornada: bloquesDe(bloques, persona, "JORNADA", d),
    despacho: bloquesDe(bloques, persona, "DESPACHO", d),
    refrigerio: bloquesDe(bloques, persona, "REFRIGERIO", d),
  }));
  return {
    ahora,
    siguiente: (ultima?.tipo === "ENTRADA" ? "SALIDA" : "ENTRADA") as TipoMarca,
    hoy: semana[ahora.diaSemana],
    semana,
    marcasHoy: hoy,
    marcas,
    horarioPropio: bloques.some((b) => b.usuarioId === u.id && b.tipo !== TIPO_MARCA),
    debeMarcar: debeMarcar(bloques, persona),
  };
}

/** Marca entrada o salida. Alterna sola: si lo último de hoy fue una entrada, toca salida (y al revés). */
export async function marcar(u: Quien, tipo: TipoMarca, ubicacion: { lat?: number | null; lng?: number | null; precision?: number | null }) {
  if (!esUsuarioReal(u.id)) throw new ErrorNegocio("Este usuario de prueba no puede marcar asistencia");
  if (!debeMarcar(await horariosDeEmpresa(u.empresaId), { id: u.id, rol: u.rol })) {
    throw new ErrorNegocio(u.rol === "ADMIN" ? "Como administrador no marcas asistencia" : "Tu rol no marca asistencia en tu empresa", 403);
  }
  const ahora = horaPeru();
  const ultima = await db.asistencia.findFirst({ where: { usuarioId: u.id, empresaId: u.empresaId, dia: ahora.dia }, orderBy: { fecha: "desc" }, select: { tipo: true, fecha: true } });
  const toca: TipoMarca = ultima?.tipo === "ENTRADA" ? "SALIDA" : "ENTRADA";
  if (tipo !== toca) throw new ErrorNegocio(toca === "SALIDA" ? "Ya marcaste tu entrada: ahora te toca marcar la salida" : "Primero marca tu entrada", 409);
  // Evita la doble marca por un doble toque
  if (ultima && Date.now() - ultima.fecha.getTime() < 60_000) throw new ErrorNegocio("Acabas de marcar: espera un minuto", 429);

  let tarde: number | null = null;
  if (tipo === "ENTRADA" && !ultima) {
    const jornada = bloquesDe(await horariosDeEmpresa(u.empresaId), { id: u.id, rol: u.rol }, "JORNADA", ahora.diaSemana);
    tarde = minutosTarde(jornada, ahora.minutos);
  }
  const coordOk = typeof ubicacion.lat === "number" && typeof ubicacion.lng === "number"
    && Math.abs(ubicacion.lat) <= 90 && Math.abs(ubicacion.lng) <= 180;
  return db.asistencia.create({
    data: {
      empresaId: u.empresaId, usuarioId: u.id, tipo, dia: ahora.dia,
      lat: coordOk ? ubicacion.lat : null, lng: coordOk ? ubicacion.lng : null,
      precision: coordOk && typeof ubicacion.precision === "number" ? Math.round(ubicacion.precision) : null,
      minutosTarde: tarde,
    },
    select: CAMPOS_MARCA,
  });
}

// ─────────── Asistencia del equipo (ADMIN / logística) ───────────

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Días AAAA-MM-DD entre dos fechas (incluidas) */
function diasEntre(desde: string, hasta: string) {
  const out: string[] = [];
  for (let t = Date.parse(`${desde}T12:00:00Z`); t <= Date.parse(`${hasta}T12:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export type EstadoDia = "PRESENTE" | "TARDE" | "FALTA" | "SIN_MARCAR" | "LIBRE" | "TRABAJO_EXTRA" | "JUSTIFICADA";

/**
 * Una fila por persona y día del periodo: primera entrada, última salida, horas trabajadas, tardanza, ubicación y estado.
 * Hoy, quien tiene jornada y aún no marcó sale "Sin marcar" (no "Falta"). Días sin jornada ni marcas no salen.
 */
export async function asistenciaEquipo(u: Quien, desdeTxt?: string | null, hastaTxt?: string | null) {
  exigirLogistica(u);
  const ahora = horaPeru();
  const hasta = hastaTxt && DIA.test(hastaTxt) ? (hastaTxt > ahora.dia ? ahora.dia : hastaTxt) : ahora.dia;
  const desde = desdeTxt && DIA.test(desdeTxt) ? desdeTxt : hasta;
  if (desde > hasta) throw new ErrorNegocio("La fecha de inicio es posterior a la final");
  const dias = diasEntre(desde, hasta);
  if (dias.length > 62) throw new ErrorNegocio("Elige un periodo de hasta 62 días");

  const [personas, bloques, marcas, justificaciones] = await Promise.all([
    personasDeEmpresa(u.empresaId),
    horariosDeEmpresa(u.empresaId),
    db.asistencia.findMany({ where: { empresaId: u.empresaId, dia: { gte: desde, lte: hasta } }, select: { ...CAMPOS_MARCA, usuarioId: true }, orderBy: { fecha: "asc" } }),
    justificadasEntre(u.empresaId, desde, hasta),
  ]);
  const porPersonaDia = new Map<string, typeof marcas>();
  for (const m of marcas) {
    const k = `${m.usuarioId}|${m.dia}`;
    porPersonaDia.set(k, [...(porPersonaDia.get(k) ?? []), m]);
  }

  const filas: Record<string, unknown>[] = [];
  for (const p of personas) {
    const persona = { id: p.id, rol: p.rol };
    // Quien no marca asistencia (por defecto, el administrador) no sale en el control
    if (!debeMarcar(bloques, persona)) continue;
    for (const dia of dias) {
      const jornada = bloquesDe(bloques, persona, "JORNADA", diaSemanaDe(dia));
      const ms = porPersonaDia.get(`${p.id}|${dia}`) ?? [];
      const js = justificaciones.get(`${p.id}|${dia}`) ?? [];
      if (!jornada.length && !ms.length && !js.length) continue;
      const entradas = ms.filter((m) => m.tipo === "ENTRADA"), salidas = ms.filter((m) => m.tipo === "SALIDA");
      const primera = entradas[0] ?? null, ultimaSalida = salidas.at(-1) ?? null;
      const conMin = ms.map((m) => ({ tipo: m.tipo, minutos: horaPeru(m.fecha).minutos }));
      const esHoy = dia === ahora.dia;
      const trabajados = minutosTrabajados(conMin, esHoy ? ahora.minutos : undefined);
      const fin = jornada.at(-1);
      const salioAntes = fin && ultimaSalida && ms.at(-1)?.tipo === "SALIDA" ? Math.max(0, aMinutos(fin.horaFin) - horaPeru(ultimaSalida.fecha).minutos) : 0;
      let estado: EstadoDia;
      if (!ms.length) estado = esHoy ? "SIN_MARCAR" : "FALTA";
      else if (!jornada.length) estado = "TRABAJO_EXTRA";
      else estado = (primera?.minutosTarde ?? 0) > 0 ? "TARDE" : "PRESENTE";
      // Falta o tardanza con justificación aprobada: cuenta como justificada
      const aprobada = js.find((j) => j.estado === "APROBADA");
      if (aprobada && (estado === "FALTA" || estado === "TARDE" || estado === "SIN_MARCAR")) estado = "JUSTIFICADA";
      filas.push({
        id: `${p.id}|${dia}`, usuarioId: p.id, nombre: p.nombre, usuario: p.usuario, rol: p.rol,
        rolNombre: p.rolEmpresa?.nombre ?? null, almacen: p.almacen?.nombre ?? null, dia,
        horario: textoBloques(jornada) || null,
        entrada: primera?.fecha ?? null, salida: ms.at(-1)?.tipo === "SALIDA" ? ultimaSalida?.fecha ?? null : null,
        enTurno: ms.at(-1)?.tipo === "ENTRADA",
        minutosTarde: primera?.minutosTarde ?? 0, minutosSalioAntes: salioAntes, minutosTrabajados: trabajados,
        marcas: ms.length,
        ubicacionEntrada: primera?.lat != null && primera.lng != null ? { lat: primera.lat, lng: primera.lng, precision: primera.precision } : null,
        ubicacionSalida: ultimaSalida?.lat != null && ultimaSalida.lng != null ? { lat: ultimaSalida.lat, lng: ultimaSalida.lng, precision: ultimaSalida.precision } : null,
        estado,
        justificacion: js.find((j) => j.estado === "APROBADA")?.estado ?? js.find((j) => j.estado === "PENDIENTE")?.estado ?? (js[0]?.estado ?? null),
      });
    }
  }
  return { desde, hasta, hoy: ahora.dia, filas };
}

// ─────────── Despacho fuera de horario ───────────

/**
 * Si la persona tiene horario de despacho y ahora está fuera de él, devuelve el aviso; si no, null.
 * No bloquea nada (decisión del dueño: "deja, pero avisa"); quien llama lo anota en el historial.
 */
export async function avisoDespacho(u: Quien): Promise<string | null> {
  try {
    const bloques = await horariosDeEmpresa(u.empresaId);
    const persona = { id: u.id, rol: u.rol };
    if (!tieneHorario(bloques, persona, "DESPACHO")) return null;
    const ahora = horaPeru();
    const hoy = bloquesDe(bloques, persona, "DESPACHO", ahora.diaSemana);
    if (dentroDe(hoy, ahora.minutos)) return null;
    return hoy.length
      ? `Fuera del horario de despacho (${textoBloques(hoy)}): quedó anotado en el historial`
      : "Hoy no tienes horario de despacho: quedó anotado en el historial";
  } catch (e) {
    // La tabla aún no existe o la base falla: el despacho sigue igual, sin aviso
    console.error("[personal] no se pudo revisar el horario de despacho:", e instanceof Error ? e.message : e);
    return null;
  }
}
