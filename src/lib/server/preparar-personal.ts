// Preparar la sección Personal en la base (solo el dueño de la plataforma, con un botón en Empresas clientes).
// Crea las 4 tablas NUEVAS (HorarioEquipo, Asistencia, Tarea, Justificacion) con la misma conexión que ya usa Pirwa en Vercel,
// para no tener que correr comandos desde una laptop. Las sentencias son las de prisma/sql/2026-12-04-personal.sql
// (solo CREATE TABLE / CREATE INDEX IF NOT EXISTS: no borran ni cambian nada existente y se pueden correr más de una vez)
// y van todas en una sola transacción: o se crean todas, o ninguna.
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

export const TABLAS_PERSONAL = ["HorarioEquipo", "Asistencia", "Tarea", "Justificacion"] as const;

/** Copia exacta de prisma/sql/2026-12-04-personal.sql (sin comentarios ni BEGIN/COMMIT). */
const SENTENCIAS: string[] = [
  "CREATE TABLE IF NOT EXISTS \"HorarioEquipo\" (\n    \"id\" TEXT NOT NULL,\n    \"empresaId\" TEXT NOT NULL,\n    \"rol\" TEXT,\n    \"usuarioId\" TEXT,\n    \"tipo\" TEXT NOT NULL,\n    \"dias\" INTEGER[],\n    \"horaInicio\" TEXT NOT NULL,\n    \"horaFin\" TEXT NOT NULL,\n    \"tolerancia\" INTEGER NOT NULL DEFAULT 5,\n    \"createdAt\" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,\n    \"updatedAt\" TIMESTAMP(3) NOT NULL,\n    CONSTRAINT \"HorarioEquipo_pkey\" PRIMARY KEY (\"id\")\n)",
  "CREATE TABLE IF NOT EXISTS \"Asistencia\" (\n    \"id\" TEXT NOT NULL,\n    \"empresaId\" TEXT NOT NULL,\n    \"usuarioId\" TEXT NOT NULL,\n    \"tipo\" TEXT NOT NULL,\n    \"fecha\" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,\n    \"dia\" TEXT NOT NULL,\n    \"lat\" DOUBLE PRECISION,\n    \"lng\" DOUBLE PRECISION,\n    \"precision\" DOUBLE PRECISION,\n    \"minutosTarde\" INTEGER,\n    \"createdAt\" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,\n    CONSTRAINT \"Asistencia_pkey\" PRIMARY KEY (\"id\")\n)",
  "CREATE TABLE IF NOT EXISTS \"Tarea\" (\n    \"id\" TEXT NOT NULL,\n    \"empresaId\" TEXT NOT NULL,\n    \"titulo\" TEXT NOT NULL,\n    \"descripcion\" TEXT,\n    \"asignadoId\" TEXT NOT NULL,\n    \"creadoPorId\" TEXT NOT NULL,\n    \"creadoPor\" TEXT NOT NULL,\n    \"prioridad\" TEXT NOT NULL DEFAULT 'MEDIA',\n    \"estado\" TEXT NOT NULL DEFAULT 'PENDIENTE',\n    \"fechaLimite\" TIMESTAMP(3),\n    \"nota\" TEXT,\n    \"iniciadaEn\" TIMESTAMP(3),\n    \"terminadaEn\" TIMESTAMP(3),\n    \"createdAt\" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,\n    \"updatedAt\" TIMESTAMP(3) NOT NULL,\n    CONSTRAINT \"Tarea_pkey\" PRIMARY KEY (\"id\")\n)",
  "CREATE TABLE IF NOT EXISTS \"Justificacion\" (\n    \"id\" TEXT NOT NULL,\n    \"empresaId\" TEXT NOT NULL,\n    \"usuarioId\" TEXT NOT NULL,\n    \"dia\" TEXT NOT NULL,\n    \"tipo\" TEXT NOT NULL,\n    \"motivo\" TEXT NOT NULL,\n    \"estado\" TEXT NOT NULL DEFAULT 'PENDIENTE',\n    \"revisadoPorId\" TEXT,\n    \"revisadoPor\" TEXT,\n    \"revisadoEn\" TIMESTAMP(3),\n    \"respuesta\" TEXT,\n    \"createdAt\" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,\n    \"updatedAt\" TIMESTAMP(3) NOT NULL,\n    CONSTRAINT \"Justificacion_pkey\" PRIMARY KEY (\"id\")\n)",
  "CREATE INDEX IF NOT EXISTS \"HorarioEquipo_empresaId_idx\" ON \"HorarioEquipo\"(\"empresaId\")",
  "CREATE INDEX IF NOT EXISTS \"Asistencia_empresaId_dia_idx\" ON \"Asistencia\"(\"empresaId\", \"dia\")",
  "CREATE INDEX IF NOT EXISTS \"Asistencia_usuarioId_dia_idx\" ON \"Asistencia\"(\"usuarioId\", \"dia\")",
  "CREATE INDEX IF NOT EXISTS \"Tarea_empresaId_estado_idx\" ON \"Tarea\"(\"empresaId\", \"estado\")",
  "CREATE INDEX IF NOT EXISTS \"Tarea_asignadoId_estado_idx\" ON \"Tarea\"(\"asignadoId\", \"estado\")",
  "CREATE INDEX IF NOT EXISTS \"Justificacion_empresaId_estado_idx\" ON \"Justificacion\"(\"empresaId\", \"estado\")",
  "CREATE INDEX IF NOT EXISTS \"Justificacion_usuarioId_dia_idx\" ON \"Justificacion\"(\"usuarioId\", \"dia\")"
];

/** Solo se aceptan sentencias que agregan (red de seguridad por si alguien cambia la lista). */
const SOLO_AGREGA = /^CREATE (TABLE|INDEX) IF NOT EXISTS "/;

/** Qué tablas de Personal existen ya en la base. */
export async function estadoPersonal() {
  const filas = await db.$queryRawUnsafe<{ table_name: string }[]>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN (${TABLAS_PERSONAL.map((t) => `'${t}'`).join(", ")})`,
  );
  const existen = new Set(filas.map((f) => f.table_name));
  const faltan = TABLAS_PERSONAL.filter((t) => !existen.has(t));
  return { listo: faltan.length === 0, faltan };
}

/** Crea lo que falte (todo en una transacción). Devuelve el estado después. */
export async function prepararPersonal() {
  const malas = SENTENCIAS.filter((s) => !SOLO_AGREGA.test(s));
  if (malas.length) throw new ErrorNegocio("El script de la sección Personal tiene algo que no es crear tablas: no se ejecutó", 500);
  const antes = await estadoPersonal();
  if (antes.listo) return { ...antes, creadas: [] as string[] };
  await db.$transaction(SENTENCIAS.map((s) => db.$executeRawUnsafe(s)));
  const despues = await estadoPersonal();
  return { ...despues, creadas: antes.faltan.filter((t) => !despues.faltan.includes(t)) };
}

// ─────────── Activación automática ───────────
// A pedido del dueño (no puede entrar para pulsar el botón): la primera vez que alguien usa Personal o la campana,
// Pirwa crea las tablas que falten. Se revisa UNA vez por servidor (luego queda en memoria). Si dos servidores lo
// intentan a la vez y uno choca, se vuelve a revisar: si ya están, todo bien. Nunca hace fallar la pantalla.
let listaEnEsteServidor = false;
let enCurso: Promise<boolean> | null = null;

export function asegurarPersonal(): Promise<boolean> {
  if (listaEnEsteServidor) return Promise.resolve(true);
  enCurso ??= (async () => {
    try {
      const r = await prepararPersonal();
      if (r.creadas.length) console.log("[personal] tablas creadas automáticamente:", r.creadas.join(", "));
      listaEnEsteServidor = r.listo;
    } catch (e) {
      try { listaEnEsteServidor = (await estadoPersonal()).listo; } catch { /* sin base: se reintenta luego */ }
      if (!listaEnEsteServidor) console.error("[personal] no se pudieron crear las tablas:", e instanceof Error ? e.message : e);
    } finally {
      enCurso = null;
    }
    return listaEnEsteServidor;
  })();
  return enCurso;
}
