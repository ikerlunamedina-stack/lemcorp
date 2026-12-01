// Protección global (Next.js 16 "proxy", antes "middleware").
// - Sin sesión válida: "/" lleva a la página pública (/inicio), las demás páginas a /login y las APIs responden 401.
// - Con contraseña temporal: solo se permite /cambiar-password hasta cambiarla.
// Las rutas /api/v1/* además comprueban el rol en el servidor (requerirUsuario).
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESION, paginaInicial, rutaPermitidaModulos, rutaPermitidaTecnico } from "@/lib/auth-shared";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { loginDesactivado, usuarioDeTokenConCache } from "@/lib/server/auth";
import { guardarEvento, lineaLog, tocaRegistrar, type Evento } from "@/lib/server/eventos";
import { excedeUso, ipDe } from "@/lib/server/limite-intentos";

/** Tope de peticiones a las APIs por usuario y minuto (uso normal: < 100; frena scripts y robos de datos en masa) */
const MAX_API_POR_MINUTO = 300;

const PUBLICAS = new Set(["/inicio", "/login", "/terminos", "/privacidad", "/api/auth/estado", "/api/auth/setup", "/api/auth/login", "/api/auth/logout", "/api/csp-report", "/api/salud"]);
const PERMITIDAS_CON_TEMPORAL = new Set(["/cambiar-password", "/api/auth/me", "/api/auth/password"]);

/**
 * ¿La petición viene de las propias pantallas de Pirwa? El navegador manda `Origin` (o `Sec-Fetch-Site`) en los POST:
 * si es otro sitio, se rechaza aunque la persona tenga la sesión abierta (ataque CSRF). Programas sin navegador
 * (pruebas, scripts) no mandan ninguno de los dos y siguen necesitando su sesión.
 */
function mismoOrigen(req: NextRequest): boolean {
  const origen = req.headers.get("origin");
  if (origen) {
    try {
      const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      return !!host && new URL(origen).host === host;
    } catch {
      return false; // "null" u otro valor raro
    }
  }
  return req.headers.get("sec-fetch-site") !== "cross-site";
}

// Cabeceras internas que el proxy pasa a las rutas (IP, ruta, usuario) para el registro del sistema.
// Se borran siempre las que mande el navegador: nadie puede hacerse pasar por otro usuario con ellas.
const CABECERAS_INTERNAS = ["x-pirwa-ip", "x-pirwa-ruta", "x-pirwa-metodo", "x-pirwa-uid", "x-pirwa-empresa", "x-pirwa-usuario"];

function seguir(req: NextRequest, usuario?: UsuarioSesion | null) {
  const h = new Headers(req.headers);
  for (const c of CABECERAS_INTERNAS) h.delete(c);
  const ip = ipDe(req);
  if (ip) h.set("x-pirwa-ip", ip);
  h.set("x-pirwa-ruta", req.nextUrl.pathname.slice(0, 300));
  h.set("x-pirwa-metodo", req.method);
  if (usuario) {
    h.set("x-pirwa-uid", usuario.id);
    h.set("x-pirwa-empresa", usuario.empresaId);
    h.set("x-pirwa-usuario", encodeURIComponent(usuario.nombre));
  }
  return NextResponse.next({ request: { headers: h } });
}

/** Evento de seguridad desde el proxy (un mismo tipo, IP y ruta se guarda como mucho una vez por minuto). */
async function eventoProxy(req: NextRequest, e: Omit<Evento, "ip" | "metodo" | "ruta" | "userAgent">, usuario?: UsuarioSesion | null) {
  const ip = ipDe(req);
  if (!tocaRegistrar(`${e.tipo}|${ip}|${usuario?.id ?? ""}|${req.nextUrl.pathname}`, 60_000)) return;
  await guardarEvento({
    ...e, ip, metodo: req.method, ruta: req.nextUrl.pathname, userAgent: req.headers.get("user-agent"),
    ...(usuario ? { usuarioId: usuario.id, usuario: usuario.nombre, empresaId: usuario.empresaId } : {}),
  });
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // Lo que cambia datos (POST, PUT, PATCH, DELETE) solo se acepta desde Pirwa mismo
  if (pathname.startsWith("/api/") && pathname !== "/api/csp-report" && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !mismoOrigen(req)) {
    await eventoProxy(req, { nivel: "alerta", tipo: "Petición desde otro sitio", estado: 403, detalle: `Origen: ${req.headers.get("origin") ?? req.headers.get("sec-fetch-site") ?? "?"}` });
    return NextResponse.json({ ok: false, error: "Petición bloqueada: no viene de Pirwa" }, { status: 403 });
  }
  // Login desactivado: acceso libre y las pantallas de acceso llevan al inicio
  if (loginDesactivado()) {
    // /login?vista=1 deja ver la pantalla de acceso (para revisarla) sin activar el inicio de sesión
    if (pathname === "/login" && req.nextUrl.searchParams.get("vista") === "1") return seguir(req);
    if (pathname === "/login" || pathname === "/cambiar-password") return NextResponse.redirect(new URL("/", req.url));
    return seguir(req);
  }
  if (PUBLICAS.has(pathname)) return seguir(req);

  const esApi = pathname.startsWith("/api/");
  const usuario = await usuarioDeTokenConCache(req.cookies.get(COOKIE_SESION)?.value);

  if (!usuario) {
    if (esApi) {
      // Solo al log del servidor (es normal tras cerrar sesión); con una cookie que ya no sirve se anota como aviso
      lineaLog({ nivel: req.cookies.get(COOKIE_SESION) ? "aviso" : "info", tipo: req.cookies.get(COOKIE_SESION) ? "Sesión vencida o cerrada" : "Sin sesión", ip: ipDe(req), metodo: req.method, ruta: pathname, estado: 401 });
      return NextResponse.json({ ok: false, error: "Debes iniciar sesión" }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    // La raíz lleva a la página pública; cualquier otra página, al login (y vuelve allí después)
    url.pathname = pathname === "/" ? "/inicio" : "/login";
    url.search = pathname !== "/" ? `?next=${encodeURIComponent(pathname + search)}` : "";
    return NextResponse.redirect(url);
  }

  // Técnico: solo su vista (sus SOT y su stock). La raíz lo lleva a /tecnico.
  if (usuario.rol === "TECNICO" && !usuario.debeCambiarPassword) {
    if (pathname === "/") return NextResponse.redirect(new URL("/tecnico", req.url));
    if (!rutaPermitidaTecnico(pathname, req.method, usuario.almacenId)) {
      await eventoProxy(req, { nivel: "aviso", tipo: esApi ? "Acceso negado" : "Pantalla sin permiso", estado: esApi ? 403 : 302, detalle: "Rol técnico" }, usuario);
      if (esApi) return NextResponse.json({ ok: false, error: "Tu rol de técnico no tiene acceso a esto" }, { status: 403 });
      return NextResponse.redirect(new URL("/tecnico", req.url));
    }
  }

  if (usuario.debeCambiarPassword && !PERMITIDAS_CON_TEMPORAL.has(pathname)) {
    if (esApi) return NextResponse.json({ ok: false, error: "Debes cambiar tu contraseña antes de continuar" }, { status: 403 });
    const url = req.nextUrl.clone();
    url.pathname = "/cambiar-password";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Rol a medida: solo las pantallas elegidas (y sus APIs); si entra a otra, va a la primera que sí puede abrir
  if (usuario.modulos && !rutaPermitidaModulos(pathname, usuario.modulos)) {
    await eventoProxy(req, { nivel: "aviso", tipo: esApi ? "Acceso negado" : "Pantalla sin permiso", estado: esApi ? 403 : 302, detalle: `Rol a medida: ${usuario.rolNombre ?? ""}` }, usuario);
    if (esApi) return NextResponse.json({ ok: false, error: "Tu rol no tiene acceso a esta pantalla" }, { status: 403 });
    return NextResponse.redirect(new URL(paginaInicial(usuario.modulos), req.url));
  }

  if (esApi && excedeUso(`api:${usuario.id}`, MAX_API_POR_MINUTO, 60_000)) {
    await eventoProxy(req, { nivel: "alerta", tipo: "Demasiadas peticiones", estado: 429, detalle: `Más de ${MAX_API_POR_MINUTO} por minuto` }, usuario);
    return NextResponse.json({ ok: false, error: "Demasiadas peticiones seguidas. Espera un minuto." }, { status: 429 });
  }

  // Log de acceso: una línea por petición permitida (solo a los logs del servidor, no a la base)
  lineaLog({ nivel: "info", tipo: "Petición", ip: ipDe(req), metodo: req.method, ruta: pathname, usuarioId: usuario.id, empresaId: usuario.empresaId });
  return seguir(req, usuario);
}

export const config = {
  // Todo excepto archivos estáticos de Next y archivos con extensión (imágenes, manifest, sw.js…)
  // (y lo de Vercel: /_vercel/insights y /_vercel/speed-insights reciben las analíticas)
  matcher: ["/((?!_next/static|_next/image|_vercel|.*\\.[a-zA-Z0-9]+$).*)"],
};
