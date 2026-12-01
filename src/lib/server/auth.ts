// Autenticación del lado del servidor: contraseñas (scrypt), sesiones con cookie
// httpOnly (solo se guarda el sha256 del token) y comprobación de roles.
import { esEmpresaDuena, esUsuarioPlataforma } from "@/lib/server/plataforma";
import { registrar } from "@/lib/server/auditoria";
import { registrarEvento } from "@/lib/server/eventos";
import { dispositivo } from "@/lib/dispositivo";
import { anotarFallo, ipBloqueada, ipDe, MAX_FALLOS_IP, MINUTOS_VENTANA_IP } from "@/lib/server/limite-intentos";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import type { RolUsuario as RolDb } from "@prisma/client";
import { db } from "@/lib/db";
import { COOKIE_SESION, DURACION_SESION_DIAS, type RolUsuario, type UsuarioSesion } from "@/lib/auth-shared";
import { ErrorNegocio } from "@/lib/server/inventario";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;

// ─────────── Contraseñas ───────────

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verificarPassword(password: string, almacenado: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = almacenado.split("$");
  if (algo !== "scrypt" || !saltB64 || !hashB64) return false;
  const esperado = Buffer.from(hashB64, "base64");
  const calculado = await scrypt(password, Buffer.from(saltB64, "base64"), esperado.length);
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado);
}

/** Contraseña temporal legible (sin caracteres ambiguos), con letras y números. */
export function passwordTemporal(): string {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const nums = "23456789";
  const todos = letras + nums;
  const b = randomBytes(10);
  let s = letras[b[0] % letras.length] + nums[b[1] % nums.length];
  for (let i = 2; i < 10; i++) s += todos[b[i] % todos.length];
  return s;
}

export function normalizarUsuario(u: string): string {
  return (u ?? "").trim().toLowerCase();
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ─────────── Caché de sesiones (la usa el proxy) ───────────
// Se guarda en globalThis para que el proxy y las rutas API del mismo proceso
// compartan la misma caché: al cerrar/revocar sesiones se vacía al instante.
// (En servidores distintos, cada uno caduca su caché en CACHE_MS como máximo.)
const CACHE_MS = 15_000;
type EntradaCache = { usuario: UsuarioSesion | null; hasta: number };
const g = globalThis as unknown as { __lemcorpSesiones?: Map<string, EntradaCache> };
const cacheSesiones = (g.__lemcorpSesiones ??= new Map<string, EntradaCache>());

export function invalidarCacheSesiones() {
  cacheSesiones.clear();
}

export async function usuarioDeTokenConCache(token: string | undefined): Promise<UsuarioSesion | null> {
  if (!token) return null;
  const clave = hashToken(token);
  const hit = cacheSesiones.get(clave);
  if (hit && hit.hasta > Date.now()) return hit.usuario;
  const usuario = await usuarioDeToken(token);
  if (cacheSesiones.size > 1000) cacheSesiones.clear();
  cacheSesiones.set(clave, { usuario, hasta: Date.now() + CACHE_MS });
  return usuario;
}

// ─────────── Sesiones ───────────

export async function crearSesion(usuarioId: string, req?: Request) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DURACION_SESION_DIAS * 86_400_000);
  await db.sesion.create({
    data: {
      tokenHash: hashToken(token),
      usuarioId,
      expiresAt,
      ip: req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
      userAgent: req?.headers.get("user-agent")?.slice(0, 300) || null,
    },
  });
  const jar = await cookies();
  jar.set(COOKIE_SESION, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function cerrarSesionActual() {
  const jar = await cookies();
  const token = jar.get(COOKIE_SESION)?.value;
  if (token) await db.sesion.deleteMany({ where: { tokenHash: hashToken(token) } });
  invalidarCacheSesiones();
  jar.delete(COOKIE_SESION);
}

/** Busca la sesión de un token y devuelve el usuario si es válida. */
export async function usuarioDeToken(token: string | undefined): Promise<UsuarioSesion | null> {
  if (!token) return null;
  const sesion = await db.sesion.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { usuario: { include: { empresa: true, almacen: true, rolEmpresa: { select: { nombre: true, modulos: true, empresaId: true } } } } },
  });
  if (!sesion || sesion.expiresAt < new Date()) return null;
  const u = sesion.usuario;
  if (!u.activo || !u.empresa.activo) return null;
  return {
    id: u.id,
    nombre: u.nombre,
    usuario: u.usuario,
    email: u.email,
    rol: u.rol as RolUsuario,
    empresaId: u.empresaId,
    empresaNombre: u.empresa.nombre,
    almacenId: u.almacenId,
    almacenNombre: u.almacen?.nombre ?? null,
    debeCambiarPassword: u.debeCambiarPassword,
    esPlataforma: await esUsuarioPlataforma(u),
    empresaDuena: await esEmpresaDuena(u.empresaId),
    // Rol a medida: limita las pantallas (solo si es de su misma empresa; el administrador nunca queda limitado)
    ...(u.rolEmpresa && u.rolEmpresa.empresaId === u.empresaId && u.rol !== "ADMIN" && u.rol !== "TECNICO"
      ? { rolNombre: u.rolEmpresa.nombre, modulos: u.rolEmpresa.modulos }
      : { rolNombre: null, modulos: null }),
  };
}

// ─────────── Login desactivado (LOGIN_DESACTIVADO=1 en .env) ───────────
// Todo funciona como si hubiera entrado el primer administrador activo. Pensado solo
// para uso local: NO dejarlo activado en un servidor accesible desde internet.
export const loginDesactivado = () => process.env.LOGIN_DESACTIVADO === "1";

async function adminImplicito(): Promise<UsuarioSesion | null> {
  // ADMIN_IMPLICITO=<usuario> elige qué administrador (y por tanto qué empresa) se usa, p. ej. demo.admin
  const elegido = process.env.ADMIN_IMPLICITO?.trim().toLowerCase();
  const u = await db.usuario.findFirst({
    where: { rol: "ADMIN", activo: true, empresa: { activo: true }, ...(elegido ? { usuario: elegido } : {}) },
    orderBy: { createdAt: "asc" },
    include: { empresa: true, almacen: true },
  });
  if (!u) return null;
  return {
    id: u.id,
    nombre: u.nombre,
    usuario: u.usuario,
    email: u.email,
    rol: "ADMIN",
    empresaId: u.empresaId,
    empresaNombre: u.empresa.nombre,
    almacenId: u.almacenId,
    almacenNombre: u.almacen?.nombre ?? null,
    debeCambiarPassword: false,
    sinLogin: true,
    esPlataforma: await esUsuarioPlataforma(u),
    empresaDuena: await esEmpresaDuena(u.empresaId),
  };
}

export async function usuarioActual(): Promise<UsuarioSesion | null> {
  if (loginDesactivado()) return adminImplicito();
  const jar = await cookies();
  return usuarioDeToken(jar.get(COOKIE_SESION)?.value);
}

/** Exige sesión (y opcionalmente uno de los roles). Lanza 401/403. */
export async function requerirUsuario(...roles: RolUsuario[]): Promise<UsuarioSesion> {
  const u = await usuarioActual();
  if (!u) throw new ErrorNegocio("Debes iniciar sesión", 401);
  if (u.debeCambiarPassword) throw new ErrorNegocio("Debes cambiar tu contraseña antes de continuar", 403);
  if (roles.length && !roles.includes(u.rol)) throw new ErrorNegocio("No tienes permiso para esta acción", 403);
  return u;
}

// ─────────── Login ───────────

/** "ariasvera@gmail.com" → "ari…(19)": se reconoce el intento sin guardar lo tecleado (puede ser una contraseña) */
export function enmascarar(texto: string): string {
  const t = texto.trim();
  return t.length <= 3 ? `…(${t.length})` : `${t.slice(0, 3)}…(${t.length})`;
}

export async function login(usuario: string, password: string, req: Request) {
  const generico = new ErrorNegocio("Usuario o contraseña incorrectos", 401);
  // Se puede entrar con el nombre de usuario o con el correo
  const id = normalizarUsuario(usuario);
  // Para el panel de Seguridad y el límite por conexión: desde dónde se intenta entrar
  const ip = ipDe(req);
  if (await ipBloqueada(ip)) {
    registrarEvento({ nivel: "alerta", tipo: "IP bloqueada por intentos", estado: 429, detalle: `${MAX_FALLOS_IP} o más intentos fallidos en ${MINUTOS_VENTANA_IP} min; ahora intentó con "${enmascarar(id)}"` }, null, 5 * 60_000);
    throw new ErrorNegocio(`Demasiados intentos fallidos desde esta conexión. Espera ${MINUTOS_VENTANA_IP} minutos e inténtalo de nuevo.`, 429, true);
  }
  const u = id.includes("@")
    ? await db.usuario.findFirst({ where: { email: { equals: id, mode: "insensitive" } }, include: { empresa: true } })
    : await db.usuario.findUnique({ where: { usuario: id }, include: { empresa: true } });
  if (!u) {
    await hashPassword(password); // igualar tiempos para no revelar si el usuario existe
    if (ip) anotarFallo(`ip:${ip}`);
    registrarEvento({ nivel: "aviso", tipo: "Usuario inexistente", estado: 401, detalle: `Intentó entrar con "${enmascarar(id)}"` });
    throw generico;
  }
  if (u.bloqueadoHasta && u.bloqueadoHasta > new Date()) {
    const min = Math.ceil((u.bloqueadoHasta.getTime() - Date.now()) / 60_000);
    registrarEvento({ nivel: "alerta", tipo: "Intento con cuenta bloqueada", estado: 429, detalle: `Falta ${min} min de bloqueo` }, u, 60_000);
    throw new ErrorNegocio(`Cuenta bloqueada por intentos fallidos. Inténtalo en ${min} min.`, 429, true);
  }
  const ok = await verificarPassword(password, u.passwordHash);
  if (!ok) {
    if (ip) anotarFallo(`ip:${ip}`);
    const intentos = u.intentosFallidos + 1;
    await db.usuario.update({
      where: { id: u.id },
      data: intentos >= MAX_INTENTOS
        ? { intentosFallidos: 0, bloqueadoHasta: new Date(Date.now() + MINUTOS_BLOQUEO * 60_000) }
        : { intentosFallidos: intentos },
    });
    registrarEvento({ nivel: intentos >= MAX_INTENTOS ? "alerta" : "aviso", tipo: intentos >= MAX_INTENTOS ? "Cuenta bloqueada" : "Contraseña incorrecta", estado: 401, detalle: `Intento ${intentos} de ${MAX_INTENTOS}` }, u);
    await registrar(u, intentos >= MAX_INTENTOS ? "Cuenta bloqueada por intentos fallidos" : "Intento fallido de entrada", "Sesión", { id: u.id, ref: u.nombre, detalle: [ip, `intento ${intentos} de ${MAX_INTENTOS}`].filter(Boolean).join(" · ") });
    throw generico;
  }
  if (!u.empresa.activo) {
    registrarEvento({ nivel: "aviso", tipo: "Entrada de empresa suspendida", estado: 403 }, u);
    throw new ErrorNegocio("El acceso de tu empresa a Pirwa está suspendido. Comunícate con Pirwa para reactivarlo.", 403, true);
  }
  if (!u.activo) {
    registrarEvento({ nivel: "aviso", tipo: "Entrada de usuario desactivado", estado: 403 }, u);
    throw new ErrorNegocio("Tu usuario está desactivado. Contacta con el administrador.", 403, true);
  }
  await db.usuario.update({
    where: { id: u.id },
    data: { intentosFallidos: 0, bloqueadoHasta: null, ultimoAcceso: new Date() },
  });
  // ¿Equipo nuevo? Se compara con los equipos de sus entradas de los últimos 90 días (si ya tiene historial)
  const ua = req.headers.get("user-agent");
  const previas = await db.eventoSistema.findMany({
    where: { usuarioId: u.id, tipo: "Inicio de sesión", createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) } },
    select: { userAgent: true }, orderBy: { createdAt: "desc" }, take: 100,
  }).catch(() => []);
  if (previas.length && !previas.some((p) => dispositivo(p.userAgent) === dispositivo(ua))) {
    registrarEvento({ nivel: "aviso", tipo: "Entrada desde un equipo nuevo", estado: 200, detalle: `${dispositivo(ua)}${ip ? ` · IP ${ip}` : ""}` }, u);
  }
  await crearSesion(u.id, req);
  await registrar(u, "Inició sesión", "Sesión", { id: u.id, ref: u.nombre, detalle: ip });
  registrarEvento({ nivel: "info", tipo: "Inicio de sesión", estado: 200 }, u);
  return { debeCambiarPassword: u.debeCambiarPassword };
}

export async function hayUsuarios(): Promise<boolean> {
  return (await db.usuario.count()) > 0;
}

export type { RolDb };
