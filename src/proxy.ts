// Protección global (Next.js 16 "proxy", antes "middleware").
// - Sin sesión válida: "/" lleva a la página pública (/inicio), las demás páginas a /login y las APIs responden 401.
// - Con contraseña temporal: solo se permite /cambiar-password hasta cambiarla.
// Las rutas /api/v1/* además comprueban el rol en el servidor (requerirUsuario).
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESION, paginaInicial, rutaPermitidaModulos, rutaPermitidaTecnico } from "@/lib/auth-shared";
import { loginDesactivado, usuarioDeTokenConCache } from "@/lib/server/auth";

const PUBLICAS = new Set(["/inicio", "/login", "/terminos", "/privacidad", "/api/auth/estado", "/api/auth/setup", "/api/auth/login", "/api/auth/logout"]);
const PERMITIDAS_CON_TEMPORAL = new Set(["/cambiar-password", "/api/auth/me", "/api/auth/password"]);

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // Login desactivado: acceso libre y las pantallas de acceso llevan al inicio
  if (loginDesactivado()) {
    // /login?vista=1 deja ver la pantalla de acceso (para revisarla) sin activar el inicio de sesión
    if (pathname === "/login" && req.nextUrl.searchParams.get("vista") === "1") return NextResponse.next();
    if (pathname === "/login" || pathname === "/cambiar-password") return NextResponse.redirect(new URL("/", req.url));
    return NextResponse.next();
  }
  if (PUBLICAS.has(pathname)) return NextResponse.next();

  const esApi = pathname.startsWith("/api/");
  const usuario = await usuarioDeTokenConCache(req.cookies.get(COOKIE_SESION)?.value);

  if (!usuario) {
    if (esApi) return NextResponse.json({ ok: false, error: "Debes iniciar sesión" }, { status: 401 });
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
    if (esApi) return NextResponse.json({ ok: false, error: "Tu rol no tiene acceso a esta pantalla" }, { status: 403 });
    return NextResponse.redirect(new URL(paginaInicial(usuario.modulos), req.url));
  }

  return NextResponse.next();
}

export const config = {
  // Todo excepto archivos estáticos de Next y archivos con extensión (imágenes, manifest, sw.js…)
  // (y lo de Vercel: /_vercel/insights y /_vercel/speed-insights reciben las analíticas)
  matcher: ["/((?!_next/static|_next/image|_vercel|.*\\.[a-zA-Z0-9]+$).*)"],
};
