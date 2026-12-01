// Límite de intentos fallidos por conexión (IP), además del bloqueo por cuenta (5 intentos = 15 min, en auth.ts).
// Frena a quien prueba muchas contraseñas o muchos usuarios distintos desde un mismo lugar.
// Dos fuentes: la memoria del servidor (cuenta también usuarios que no existen) y el historial de la base
// (intentos fallidos con IP registrados en Auditoria), que vale aunque Vercel reparta las peticiones entre servidores.
import { db } from "@/lib/db";

export const MAX_FALLOS_IP = 20;
export const MINUTOS_VENTANA_IP = 15;
const VENTANA_MS = MINUTOS_VENTANA_IP * 60_000;

const g = globalThis as unknown as { __pirwaFallos?: Map<string, number[]> };
const fallos = (g.__pirwaFallos ??= new Map<string, number[]>());

function recientes(clave: string): number[] {
  const desde = Date.now() - VENTANA_MS;
  const lista = (fallos.get(clave) ?? []).filter((t) => t > desde);
  if (lista.length) fallos.set(clave, lista);
  else fallos.delete(clave);
  return lista;
}

/** IP del cliente (en Vercel, la primera de x-forwarded-for la pone la propia plataforma). */
export function ipDe(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || null;
}

/** Anota un intento fallido para esa clave (p. ej. "ip:1.2.3.4" o "pw:<usuarioId>"). */
export function anotarFallo(clave: string) {
  const lista = recientes(clave);
  lista.push(Date.now());
  fallos.set(clave, lista.slice(-200));
  if (fallos.size > 5000) fallos.clear(); // nunca crece sin límite
}

/** ¿Superó `max` fallos en la ventana? Solo memoria. */
export function superaLimite(clave: string, max: number): boolean {
  return recientes(clave).length >= max;
}

/** ¿Esta IP superó el límite de intentos fallidos de entrada? (memoria + historial de la base) */
export async function ipBloqueada(ip: string | null): Promise<boolean> {
  if (!ip) return false;
  if (superaLimite(`ip:${ip}`, MAX_FALLOS_IP)) return true;
  const enBase = await db.auditoria.count({
    where: {
      entidad: "Sesión",
      accion: { in: ["Intento fallido de entrada", "Cuenta bloqueada por intentos fallidos"] },
      createdAt: { gte: new Date(Date.now() - VENTANA_MS) },
      detalle: { startsWith: `${ip} ·` },
    },
  }).catch(() => 0);
  return enBase >= MAX_FALLOS_IP;
}

// ─────────── Límite de uso (cuenta cada petición, no solo los fallos) ───────────
const gu = globalThis as unknown as { __pirwaUso?: Map<string, number[]> };
const usos = (gu.__pirwaUso ??= new Map<string, number[]>());

/**
 * Anota un uso y dice si se pasó de `max` en los últimos `ventanaMs` (true = rechazar).
 * Por servidor: frena scripts o abusos (IA, importaciones, ráfagas de peticiones), no reemplaza los permisos.
 */
export function excedeUso(clave: string, max: number, ventanaMs: number): boolean {
  const desde = Date.now() - ventanaMs;
  const lista = (usos.get(clave) ?? []).filter((t) => t > desde);
  if (lista.length >= max) { usos.set(clave, lista); return true; }
  lista.push(Date.now());
  usos.set(clave, lista);
  if (usos.size > 20_000) usos.clear();
  return false;
}

/** Solo para pruebas */
export function olvidarFallos() {
  fallos.clear();
  usos.clear();
}
