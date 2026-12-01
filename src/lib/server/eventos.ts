// Registro del sistema (logs): todo lo técnico y de seguridad que pasa en Pirwa, también lo de gente sin cuenta.
// Cada evento va a dos lugares:
//  1) una línea JSON en los logs del servidor (Vercel → Logs; si se conecta un servidor de logs externo con un
//     "Log Drain", también llega allí), y
//  2) la tabla EventoSistema (se ve en Seguridad → Registro del sistema; se limpia sola a los 180 días).
// Lo de negocio (quién validó un documento, etc.) sigue en Auditoria (Historial de cambios).
// Nunca hace fallar la operación que lo llama.
import { after } from "next/server";
import { headers } from "next/headers";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";

export type NivelEvento = "info" | "aviso" | "alerta" | "error";
export interface Evento {
  nivel: NivelEvento;
  tipo: string;
  empresaId?: string | null;
  usuarioId?: string | null;
  usuario?: string | null;
  ip?: string | null;
  metodo?: string | null;
  ruta?: string | null;
  estado?: number | null;
  detalle?: string | null;
  userAgent?: string | null;
}

export const DIAS_RETENCION_EVENTOS = 180;
const corta = (s: string | null | undefined, n: number) => (s ? String(s).slice(0, n) : null);

/** Línea JSON para los logs del servidor (la lee Vercel y cualquier servidor de logs conectado). */
export function lineaLog(e: Evento) {
  if (e.nivel === "info" && process.env.NODE_ENV !== "production" && !process.env.PIRWA_LOG_DEV) return;
  const linea = JSON.stringify({ app: "pirwa", t: new Date().toISOString(), ...e });
  if (e.nivel === "error") console.error(linea);
  else if (e.nivel === "info") console.log(linea);
  else console.warn(linea);
}

/** Guarda el evento (log + tabla). Espera a que se guarde; para no demorar la respuesta usar `registrarEvento`. */
export async function guardarEvento(e: Evento) {
  lineaLog(e);
  try {
    await db.eventoSistema.create({
      data: {
        nivel: e.nivel, tipo: corta(e.tipo, 80)!, empresaId: e.empresaId ?? null, usuarioId: e.usuarioId ?? null,
        usuario: corta(e.usuario, 120), ip: corta(e.ip, 64), metodo: corta(e.metodo, 10), ruta: corta(e.ruta, 300),
        estado: e.estado ?? null, detalle: corta(e.detalle, 1000), userAgent: corta(e.userAgent, 300),
      },
    });
    // Limpieza de lo viejo de vez en cuando (sin tareas programadas)
    if (Math.random() < 0.01) {
      await db.eventoSistema.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - DIAS_RETENCION_EVENTOS * 86_400_000) } } });
    }
  } catch (err) {
    console.error(JSON.stringify({ app: "pirwa", t: new Date().toISOString(), nivel: "error", tipo: "No se pudo guardar un evento", detalle: String(err).slice(0, 300) }));
  }
}

/** Datos de la petición en curso que deja el proxy (IP, ruta, usuario). Fuera de una petición devuelve {}. */
export async function contextoPeticion(): Promise<Partial<Evento>> {
  try {
    const h = await headers();
    const nombre = h.get("x-pirwa-usuario");
    return {
      ip: h.get("x-pirwa-ip") || null,
      metodo: h.get("x-pirwa-metodo") || null,
      ruta: h.get("x-pirwa-ruta") || null,
      userAgent: h.get("user-agent") || null,
      empresaId: h.get("x-pirwa-empresa") || null,
      usuarioId: h.get("x-pirwa-uid") || null,
      usuario: nombre ? decodeURIComponent(nombre) : null,
    };
  } catch {
    return {};
  }
}

/**
 * Registra sin demorar la respuesta (se guarda justo después de responder). Completa IP/ruta/usuario de la petición.
 * `cadaMs`: si el mismo tipo de evento se repite desde la misma IP, usuario y ruta, solo se guarda uno por ventana.
 */
export function registrarEvento(e: Evento, u?: Pick<UsuarioSesion, "id" | "nombre" | "empresaId"> | null, cadaMs?: number) {
  const tarea = async () => {
    const ctx = await contextoPeticion();
    const ev = { ...ctx, ...(u ? { usuarioId: u.id, usuario: u.nombre, empresaId: u.empresaId } : {}), ...quitarVacios(e) };
    if (cadaMs && !tocaRegistrar(`${ev.tipo}|${ev.ip}|${ev.usuarioId}|${ev.ruta}`, cadaMs)) return;
    await guardarEvento(ev);
  };
  try {
    after(tarea);
  } catch {
    void tarea(); // fuera de una petición de Next (pruebas, scripts)
  }
}

function quitarVacios(e: Evento): Evento {
  return Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) as unknown as Evento;
}

// Para no llenar el registro si alguien insiste (un ataque, una pantalla que reintenta): una vez por clave y ventana
const g = globalThis as unknown as { __pirwaUltimoEvento?: Map<string, number> };
const ultimos = (g.__pirwaUltimoEvento ??= new Map<string, number>());
export function tocaRegistrar(clave: string, cadaMs: number): boolean {
  const ahora = Date.now();
  const antes = ultimos.get(clave);
  if (antes && ahora - antes < cadaMs) return false;
  if (ultimos.size > 5000) ultimos.clear();
  ultimos.set(clave, ahora);
  return true;
}

/** Código corto para que el usuario lo dicte a soporte y se encuentre el error en el registro. */
export function codigoError(): string {
  return `E-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

// ─────────── Consulta (panel de Seguridad) ───────────

export async function listarEventos(u: UsuarioSesion, f: { dias?: number; nivel?: string } = {}) {
  if (u.rol !== "ADMIN") {
    const { ErrorNegocio } = await import("@/lib/server/inventario");
    throw new ErrorNegocio("Solo el administrador ve el registro del sistema", 403);
  }
  const desde = f.dias ? new Date(Date.now() - f.dias * 86_400_000) : undefined;
  // El dueño de la plataforma ve además lo que no es de ninguna empresa (gente sin cuenta: ataques, bots)
  const deQuien = u.esPlataforma ? { OR: [{ empresaId: u.empresaId }, { empresaId: null }] } : { empresaId: u.empresaId };
  return db.eventoSistema.findMany({
    where: { ...deQuien, ...(desde ? { createdAt: { gte: desde } } : {}), ...(f.nivel ? { nivel: f.nivel } : {}) },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });
}

/** Alertas y errores de las últimas 24 h (para la campana del administrador). */
export async function alertasRecientes(u: UsuarioSesion): Promise<number> {
  const deQuien = u.esPlataforma ? { OR: [{ empresaId: u.empresaId }, { empresaId: null }] } : { empresaId: u.empresaId };
  return db.eventoSistema.count({ where: { ...deQuien, nivel: { in: ["alerta", "error"] }, createdAt: { gte: new Date(Date.now() - 86_400_000) } } }).catch(() => 0);
}
