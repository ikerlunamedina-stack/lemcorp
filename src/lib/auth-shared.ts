// Constantes y tipos de autenticación compartidos entre servidor, proxy y cliente.
// (Sin dependencias de servidor: se puede importar desde componentes cliente.)
import type { Permiso, Rol } from "@/lib/types";

export const COOKIE_SESION = "lemcorp_sesion";
export const DURACION_SESION_DIAS = 7;

export type RolUsuario = "ADMIN" | "SUPERVISOR" | "ALMACENERO" | "CONSULTA" | "TECNICO";

export const ROL_USUARIO_META: Record<RolUsuario, { label: string; desc: string }> = {
  ADMIN: { label: "Administrador", desc: "Todo dentro de la empresa: proyectos, almacenes, usuarios y operaciones" },
  SUPERVISOR: { label: "Logística / Supervisor", desc: "Opera en todos los almacenes, aprueba documentos, carga SOT y valida liquidaciones. No crea usuarios ni almacenes" },
  ALMACENERO: { label: "Almacenero", desc: "Registra movimientos solo en su almacén asignado. No aprueba ni valida liquidaciones" },
  TECNICO: { label: "Técnico", desc: "Desde su celular: rellena y envía sus SOT y ve su propio stock. Nada más" },
  CONSULTA: { label: "Consulta", desc: "Solo puede ver, no registra nada" },
};

/** Usuario de la sesión tal como lo ve el cliente (sin datos sensibles). */
export interface UsuarioSesion {
  id: string;
  nombre: string;
  usuario: string;
  email: string | null;
  rol: RolUsuario;
  empresaId: string;
  empresaNombre: string;
  almacenId: string | null;
  almacenNombre: string | null;
  debeCambiarPassword: boolean;
  /** true cuando el login está desactivado (LOGIN_DESACTIVADO=1): se entra directo como administrador */
  sinLogin?: boolean;
  /** Dueño de la plataforma: da de alta y suspende empresas clientes (ver src/lib/server/plataforma.ts) */
  esPlataforma?: boolean;
}

/** Permisos de las pantallas antiguas (menú) según el rol real del servidor. */
const SOLO_LECTURA: Permiso[] = [
  "ver_dashboard", "ver_inventario", "ver_despachos", "ver_equipos", "ver_horario",
  "ver_bloc", "ver_empresa", "ver_notificaciones",
];
const ROL_A_ROL_ANTIGUO: Record<Exclude<RolUsuario, "CONSULTA" | "TECNICO">, Rol> = {
  ADMIN: "administrador",
  SUPERVISOR: "jefe_operaciones",
  ALMACENERO: "almacenero",
};
export function permisosDeRol(rol: RolUsuario, porRol: Record<Rol, Permiso[]>): Permiso[] {
  if (rol === "TECNICO") return []; // su menú es aparte (Mis SOT · Mi stock)
  return rol === "CONSULTA" ? SOLO_LECTURA : porRol[ROL_A_ROL_ANTIGUO[rol]];
}

/** Roles que validan liquidaciones, aprueban documentos y cargan SOT (logística). */
export const ROLES_LOGISTICA: RolUsuario[] = ["ADMIN", "SUPERVISOR"];
export const esLogistica = (rol?: RolUsuario | null) => !!rol && ROLES_LOGISTICA.includes(rol);

/**
 * Rutas a las que puede entrar un técnico (el resto se le bloquea en el proxy).
 * Además, cada API comprueba que solo vea y toque lo de SU almacén.
 */
export function rutaPermitidaTecnico(pathname: string, metodo: string, almacenId: string | null): boolean {
  if (pathname === "/tecnico" || pathname === "/solicitudes" || pathname === "/cambiar-password" || pathname.startsWith("/api/auth/")) return true;
  if (/^\/liquidaciones\/[^/]+$/.test(pathname) && pathname !== "/liquidaciones/cargar" && pathname !== "/liquidaciones/servicios") return true;
  if (almacenId && pathname === `/stock/${almacenId}`) return true;
  // Pedir reabastecimiento y confirmar lo que recibe (la API comprueba que sea de SU almacén)
  // Su bloc de notas y su horario personales (cada API filtra por el propio usuario)
  if (pathname === "/api/v1/mis-notas" || pathname === "/api/v1/mi-horario") return true;
  if (pathname === "/api/v1/reabastecimiento") return metodo === "GET" || metodo === "POST";
  if (/^\/api\/v1\/reabastecimiento\/[^/]+$/.test(pathname)) return metodo === "POST";
  if (/^\/api\/v1\/ordenes(\/[^/]+)?$/.test(pathname) && pathname !== "/api/v1/ordenes/carga") return metodo !== "POST" || pathname !== "/api/v1/ordenes";
  if (metodo === "GET" && ["/api/v1/avisos", "/api/v1/stock", "/api/v1/stock/series", "/api/v1/equipos", "/api/v1/productos", "/api/v1/servicios", "/api/v1/estructura"].includes(pathname)) return true;
  return false;
}

/** Reglas mínimas de contraseña. Devuelve el motivo si no es válida. */
export function problemaPassword(pw: string): string | null {
  if (pw.length < 8) return "Debe tener al menos 8 caracteres";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Debe combinar letras y números";
  return null;
}
