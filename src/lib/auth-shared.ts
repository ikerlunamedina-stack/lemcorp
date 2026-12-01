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
  /** Es de la empresa del dueño (LEMCORP): la única que usa los datos del sistema anterior (blob compartido). */
  empresaDuena?: boolean;
  /** Rol a medida (RolEmpresa): su nombre y las pantallas que puede abrir. null = sin rol a medida. */
  rolNombre?: string | null;
  modulos?: string[] | null;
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
  // Su asistencia: marca entrada/salida y ve su horario (la API solo toca lo del propio usuario)
  if (pathname === "/asistencia" || pathname === "/api/v1/asistencia") return true;
  // Sus tareas y sus justificaciones (cada API filtra lo del propio usuario)
  if (pathname === "/tareas" || pathname === "/api/v1/tareas" || pathname === "/api/v1/justificaciones") return true;
  if (pathname === "/api/v1/reabastecimiento") return metodo === "GET" || metodo === "POST";
  if (/^\/api\/v1\/reabastecimiento\/[^/]+$/.test(pathname)) return metodo === "POST";
  if (/^\/api\/v1\/ordenes(\/[^/]+)?$/.test(pathname) && pathname !== "/api/v1/ordenes/carga") return metodo !== "POST" || pathname !== "/api/v1/ordenes";
  if (metodo === "GET" && ["/api/v1/avisos", "/api/v1/stock", "/api/v1/stock/series", "/api/v1/equipos", "/api/v1/productos", "/api/v1/servicios", "/api/v1/estructura"].includes(pathname)) return true;
  return false;
}

/** Reglas mínimas de contraseña. Devuelve el motivo si no es válida. */
// Palabras que no pueden ser la base de una contraseña (se miran solo sus letras: "Password2024" → "password")
const PALABRAS_COMUNES = new Set([
  "password", "contrasena", "contraseña", "clave", "qwerty", "qwertyuiop", "asdf", "asdfgh", "zxcvbn", "admin", "administrador",
  "usuario", "user", "pirwa", "lemcorp", "almacen", "tecnico", "peru", "lima", "bienvenido", "welcome", "iloveyou", "teamo",
  "abc", "abcd", "abcdef", "qaz", "wsx", "test", "prueba", "demo", "secret", "secreto", "login", "hola", "pass",
]);

/** Regla de contraseñas (la usan las pantallas y el servidor). `usuario`: no puede ir dentro de la contraseña. */
export function problemaPassword(pw: string, usuario?: string | null): string | null {
  if (pw.length < 10) return "Debe tener al menos 10 caracteres";
  if (!/[A-Za-zÑñ]/.test(pw) || !/\d/.test(pw)) return "Debe combinar letras y números";
  const letras = pw.toLowerCase().replace(/[^a-zñ]/g, "");
  if (letras.length <= 2 || PALABRAS_COMUNES.has(letras) || /^(.)\1+$/.test(letras)) return "Es demasiado común o fácil de adivinar";
  const u = (usuario ?? "").toLowerCase().split("@")[0];
  if (u.length >= 4 && pw.toLowerCase().includes(u)) return "No puede contener tu nombre de usuario";
  return null;
}

// ─────────── Roles a medida: pantallas que se pueden permitir ───────────
// Un rol a medida (tabla RolEmpresa) parte de un rol fijo (`base`: lo que puede HACER) y solo puede abrir los módulos
// elegidos. El proxy bloquea las páginas y APIs propias de los módulos no permitidos; los documentos (recepciones,
// transferencias, salidas) se comprueban además por tipo en exigirPermisoDocumento. Lo que no es de ningún módulo
// (sesión, avisos, notas, catálogos que usan los formularios) queda libre.

/** Roles fijos que pueden ser base de un rol a medida (el administrador y el técnico tienen su propio mundo). */
export const BASES_ROL_A_MEDIDA: RolUsuario[] = ["SUPERVISOR", "ALMACENERO", "CONSULTA"];

export interface ModuloPermiso { id: string; label: string; grupo: string; paginas: string[]; apis?: string[] }

export const MODULOS: ModuloPermiso[] = [
  { id: "inicio", label: "Inicio (tablero)", grupo: "General", paginas: ["/"], apis: ["/api/v1/panel"] },
  { id: "recepciones", label: "Recepciones", grupo: "Operaciones", paginas: ["/recepciones"] },
  { id: "transferencias", label: "Transferencias", grupo: "Operaciones", paginas: ["/transferencias"] },
  { id: "salidas", label: "Salidas", grupo: "Operaciones", paginas: ["/salidas"] },
  { id: "retirados", label: "Equipos por devolver", grupo: "Operaciones", paginas: ["/retirados"], apis: ["/api/v1/retirados"] },
  { id: "liquidaciones", label: "Liquidaciones (SOT)", grupo: "Operaciones", paginas: ["/liquidaciones", "/tecnico"], apis: ["/api/v1/ordenes", "/api/v1/servicios"] },
  { id: "estructura", label: "Proyectos y almacenes", grupo: "Maestros", paginas: ["/estructura"] },
  { id: "productos", label: "Productos", grupo: "Maestros", paginas: ["/productos"] },
  { id: "equipos", label: "Equipos y series", grupo: "Maestros", paginas: ["/equipos"], apis: ["/api/v1/equipos/lista", "/api/v1/equipos/macs"] },
  { id: "socios", label: "Socios", grupo: "Maestros", paginas: ["/socios"] },
  { id: "stock", label: "Stock por almacén", grupo: "Reportes", paginas: ["/stock"] },
  { id: "kardex", label: "Kardex", grupo: "Reportes", paginas: ["/kardex"], apis: ["/api/v1/kardex"] },
  { id: "valorizado", label: "Stock valorizado", grupo: "Reportes", paginas: ["/valorizado"], apis: ["/api/v1/valorizado"] },
  { id: "cuadre", label: "Cuadre por técnico", grupo: "Reportes", paginas: ["/cuadre"], apis: ["/api/v1/cuadre"] },
  { id: "consumo", label: "Consumo por SOT", grupo: "Reportes", paginas: ["/consumo"], apis: ["/api/v1/consumo"] },
  { id: "herramientas", label: "Herramientas y EPP", grupo: "Reportes", paginas: ["/herramientas"], apis: ["/api/v1/herramientas"] },
  { id: "personal", label: "Horarios y asistencia del equipo", grupo: "Personal", paginas: ["/personal"], apis: ["/api/v1/personal"] },
  { id: "pistolear", label: "Pistolear series", grupo: "Herramientas", paginas: ["/pistolear"] },
  { id: "horario", label: "Horario", grupo: "Herramientas", paginas: ["/horario"] },
  { id: "historial", label: "Historial de cambios", grupo: "Herramientas", paginas: ["/historial"], apis: ["/api/v1/historial"] },
  { id: "ia", label: "Alana (asistente IA)", grupo: "Herramientas", paginas: ["/ia"], apis: ["/api/ia"] },
];
export const IDS_MODULOS = MODULOS.map((m) => m.id);

const coincide = (pathname: string, base: string) => (base === "/" ? pathname === "/" : pathname === base || pathname.startsWith(base + "/"));

/** Módulo al que pertenece una página o API (la coincidencia más específica), o null si no es de ninguno. */
export function moduloDeRuta(pathname: string): string | null {
  let mejor: { id: string; largo: number } | null = null;
  for (const m of MODULOS) {
    for (const r of [...m.paginas, ...(m.apis ?? [])]) {
      if (coincide(pathname, r) && (!mejor || r.length > mejor.largo)) mejor = { id: m.id, largo: r.length };
    }
  }
  return mejor?.id ?? null;
}

/** `modulos` null = sin rol a medida (manda solo su rol fijo). */
export function rutaPermitidaModulos(pathname: string, modulos: string[] | null | undefined): boolean {
  if (!modulos) return true;
  const m = moduloDeRuta(pathname);
  return !m || modulos.includes(m);
}

/** Primera página que puede abrir un usuario con rol a medida (a donde se le lleva si entra a algo no permitido). */
export function paginaInicial(modulos: string[] | null | undefined): string {
  if (!modulos || modulos.includes("inicio")) return "/";
  return MODULOS.find((m) => modulos.includes(m.id))?.paginas[0] ?? "/cambiar-password";
}

/** Tipo de documento → módulo (para exigirPermisoDocumento) */
export const MODULO_DE_DOCUMENTO: Record<string, string> = { ENTRADA: "recepciones", TRANSFERENCIA: "transferencias", SALIDA: "salidas" };
