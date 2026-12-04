"use client";
// Barra superior corporativa: marca, secciones con desplegables agrupados,
// empresa activa, avisos y menú de usuario. En el celular: barra inferior con lo más usado
// (según el rol) y "Menú", que abre el menú lateral con todo lo demás.
import { CampanaAvisos } from "@/components/lem/campana-avisos";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight, Bell, Building2, ChevronDown, ChevronRight, CircleUser, ClipboardCheck, ClipboardList, Fingerprint, Home, ListTodo, KeyRound, LogOut, Menu, Monitor, Moon,
  Package, PackagePlus, Smartphone, Sun, SunMoon, Warehouse, X, type LucideIcon,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ROL_META, type Permiso, type Tema } from "@/lib/types";
import { useAuth } from "@/components/lem/auth-provider";
import { ROL_USUARIO_META, rutaPermitidaModulos } from "@/lib/auth-shared";
import { PirwaMark } from "@/components/lem/pirwa-logo";
import { MOSTRAR_HEREDADAS, SECCIONES, estaActivo, itemsDeSeccion, ubicar, visibleEnMenu, type ItemNav, type SeccionNav } from "@/lib/navegacion";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
  DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";

const sinSuscripcion = () => () => {};

function iniciales(nombre: string): string {
  const partes = (nombre || "").trim().split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return (partes[0][0] + partes[1][0]).toUpperCase();
  return (partes[0] ?? "").slice(0, 2).toUpperCase() || "··";
}

const TEMAS: { valor: Tema; label: string; icon: typeof Sun }[] = [
  { valor: "oscuro", label: "Oscuro", icon: Moon },
  { valor: "claro", label: "Claro", icon: Sun },
  { valor: "sistema", label: "Sistema", icon: Monitor },
];

/** Barra inferior del celular (no técnicos): cada acceso sale solo si el rol ve esa pantalla en el menú */
const ACCESOS_MOVIL: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/stock", label: "Stock", icon: Warehouse },
  { href: "/transferencias", label: "Transferencias", icon: ArrowLeftRight },
  { href: "/liquidaciones", label: "SOT", icon: ClipboardCheck },
];

const itemMenuCls =
  "relative flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-[13px] outline-none transition-colors focus:bg-accent [&>svg]:size-4 [&>svg]:shrink-0";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  // Precarga: al pasar el mouse (o enfocar) por un enlace, la pantalla se descarga antes del clic
  const precargar = (href: string) => { try { router.prefetch(href); } catch { /* sin precarga */ } };
  // El menú ya no se vuelve a montar al cambiar de pantalla: al elegir una opción se cierra a mano
  const [cerrado, setCerrado] = useState<string | null>(null);
  const elegir = (seccion: string) => {
    setCerrado(seccion);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const products = useStore((s) => s.products);
  const settings = useStore((s) => s.settings);
  const setSetting = useStore((s) => s.setSetting);
  const bajoStockVisto = useStore((s) => s.bajoStockVisto);
  const marcarBajoStockVisto = useStore((s) => s.marcarBajoStockVisto);
  const miembros = useStore((s) => s.miembros);
  const sesionUsuarioId = useStore((s) => s.sesionUsuarioId);
  const cerrarSesionLocal = useStore((s) => s.cerrarSesion);
  const empresaLocal = useStore((s) => s.empresa);
  const auth = useAuth();
  const tienePermisoStore = useStore((s) => s.tienePermiso);
  useStore((s) => s.permisosServidor); // re-render al llegar los permisos del servidor
  // Hasta cargar la sesión no se pinta nada que dependa del rol (HTML de servidor = primer render).
  const tienePermiso = (p: Permiso) => !auth.cargando && tienePermisoStore(p);
  // Rol a medida: el menú muestra solo sus pantallas (el proxy además bloquea las demás)
  // El Horario usa datos compartidos del sistema anterior: solo lo ve la empresa del dueño
  const SOLO_EMPRESA_DUENA = ["/horario"];
  // El administrador controla al personal: no marca asistencia (cada empresa puede cambiarlo en Horarios por rol)
  const SIN_ADMIN = ["/asistencia"];
  const enSuRol = (href: string) => rutaPermitidaModulos(href, auth.usuario?.modulos)
    && (!SOLO_EMPRESA_DUENA.includes(href) || !!auth.usuario?.empresaDuena)
    && !(SIN_ADMIN.includes(href) && auth.usuario?.rol === "ADMIN");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  // Deslizar el menú lateral hacia la izquierda con el dedo lo cierra (como en las apps)
  const toqueX = useRef<number | null>(null);

  const bajoStock = products.filter((p) => p.minStock && p.minStock > 0 && p.quantity <= p.minStock).length;
  const badgeCount = Math.max(0, bajoStock - bajoStockVisto);
  useEffect(() => {
    if (pathname === "/notificaciones" && bajoStock > 0) marcarBajoStockVisto(bajoStock);
  }, [pathname, bajoStock, marcarBajoStockVisto]);

  const miembroActual = sesionUsuarioId ? miembros.find((m) => m.id === sesionUsuarioId) : null;
  const nombreUsuario = auth.usuario?.nombre || (auth.cargando ? "" : miembroActual?.nombre || settings.usuario || "");
  const rolLabel = auth.cargando
    ? ""
    : auth.usuario
      ? `${auth.usuario.rolNombre ?? ROL_USUARIO_META[auth.usuario.rol].label}${auth.usuario.almacenNombre ? ` · ${auth.usuario.almacenNombre}` : ""}`
      : miembroActual ? ROL_META[miembroActual.rol].short : "";
  const empresaNombre = auth.usuario?.empresaNombre || empresaLocal?.nombre || "Pirwa";

  // Técnico: menú propio y mínimo (sus SOT y su stock)
  const tecnico = auth.usuario?.rol === "TECNICO";
  const SECCIONES_TECNICO: SeccionNav[] = tecnico ? [
    { label: "Mis SOT", item: { href: "/tecnico", label: "Mis SOT", icon: Smartphone, permiso: "ver_dashboard" } },
    ...(auth.usuario?.almacenId ? [{ label: "Mi stock", item: { href: `/stock/${auth.usuario.almacenId}`, label: "Mi stock", icon: Package, permiso: "ver_dashboard" as Permiso } }] : []),
    { label: "Mi asistencia", item: { href: "/asistencia", label: "Mi asistencia", icon: Fingerprint, permiso: "ver_dashboard" } },
    { label: "Mis tareas", item: { href: "/tareas", label: "Mis tareas", icon: ListTodo, permiso: "ver_dashboard" } },
  ] : [];
  // Secciones/grupos visibles según el rol
  const visibles = tecnico ? SECCIONES_TECNICO : SECCIONES.map((s): SeccionNav | null => {
    if (s.item) return tienePermiso(s.item.permiso) && visibleEnMenu(s.item) && enSuRol(s.item.href) ? s : null;
    const grupos = (s.grupos ?? [])
      .map((g) => ({ ...g, items: g.items.filter((i) => tienePermiso(i.permiso) && visibleEnMenu(i) && enSuRol(i.href)) }))
      .filter((g) => g.items.length > 0);
    return grupos.length ? { ...s, grupos } : null;
  }).filter((s): s is SeccionNav => s !== null);

  // Barra inferior del celular: lo más usado a un toque. Hasta saber el rol no se pinta ningún acceso.
  const accesosMovil: { href: string; label: string; icon: LucideIcon; activo: boolean }[] = auth.cargando ? [] : tecnico
    ? [
        { href: "/tecnico", label: "Mis SOT", icon: ClipboardList, activo: pathname === "/tecnico" || !!pathname?.startsWith("/liquidaciones/") },
        ...(auth.usuario?.almacenId ? [{ href: `/stock/${auth.usuario.almacenId}`, label: "Mi stock", icon: Package, activo: !!pathname?.startsWith("/stock") }] : []),
        { href: "/solicitudes", label: "Solicitudes", icon: PackagePlus, activo: pathname === "/solicitudes" },
      ]
    : ACCESOS_MOVIL.flatMap((a) => {
        const item = SECCIONES.flatMap(itemsDeSeccion).find((i) => i.href === a.href);
        return item && tienePermiso(item.permiso) && visibleEnMenu(item) && enSuRol(item.href) ? [{ ...a, activo: estaActivo(item, pathname) }] : [];
      });

  const salir = () => {
    if (auth.usuario) void auth.cerrarSesion();
    else if (sesionUsuarioId) cerrarSesionLocal();
  };

  return (
    <>
      <header
        className="sticky top-0 z-50 select-none border-b border-border bg-sidebar/95 backdrop-blur supports-[backdrop-filter]:bg-sidebar/85"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="flex h-12 items-center gap-2 px-3 lg:px-5">
          <Link href="/" className="mr-3 flex shrink-0 items-center rounded-md focus-visible:ring-2 focus-visible:ring-ring" aria-label="Pirwa — Inicio">
            <LogoInteractivo />
          </Link>

          {/* Navegación de escritorio */}
          <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Principal">
            {visibles.map((s) => {
              if (s.item) {
                const activo = estaActivo(s.item, pathname);
                return (
                  <Link
                    key={s.label}
                    href={s.item.href}
                    onMouseEnter={() => precargar(s.item!.href)}
                    onFocus={() => precargar(s.item!.href)}
                    aria-current={activo ? "page" : undefined}
                    className={cn(
                      "flex h-8 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors",
                      activo ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    {s.label}
                  </Link>
                );
              }
              const activo = itemsDeSeccion(s).some((i) => estaActivo(i, pathname));
              return (
                <div
                  key={s.label}
                  className="group relative"
                  // Al acercarse a la sección se precargan todas sus pantallas
                  onMouseEnter={() => { itemsDeSeccion(s).forEach((i) => precargar(i.href)); }}
                  onMouseLeave={() => { if (cerrado === s.label) setCerrado(null); }}
                >
                  <button
                    type="button"
                    aria-haspopup="menu"
                    className={cn(
                      "flex h-8 items-center gap-1 rounded-md px-2.5 text-[13px] font-medium transition-colors",
                      activo ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                      "group-focus-within:bg-accent/60 group-focus-within:text-foreground",
                    )}
                  >
                    {s.label}
                    <ChevronDown className="h-3.5 w-3.5 opacity-60 transition-transform duration-200 group-hover:rotate-180" />
                  </button>
                  <div
                    style={cerrado === s.label ? { visibility: "hidden", opacity: 0 } : undefined}
                    className={cn(
                      "invisible absolute left-0 top-full z-50 pt-1.5 opacity-0 transition-[opacity,transform,visibility] duration-150",
                      "translate-y-1 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100",
                      "group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100",
                    )}
                  >
                    <div role="menu" className="min-w-[240px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
                      {s.grupos!.map((g, gi) => (
                        <div key={gi} className={cn(gi > 0 && "mt-1 border-t border-border pt-1")}>
                          {g.titulo && (
                            <p className="px-2 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">{g.titulo}</p>
                          )}
                          {g.items.map((i) => (
                            <ItemDesplegable key={i.href} item={i} activo={ubicar(pathname).item?.href === i.href} onElegir={() => elegir(s.label)} />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </nav>

          {/* Zona derecha */}
          <div className="ml-auto flex items-center gap-1">
            <div className="hidden h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12px] font-medium text-muted-foreground sm:flex">
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span className="max-w-[160px] truncate">{empresaNombre}</span>
            </div>

            {auth.usuario && <CampanaAvisos />}

            {MOSTRAR_HEREDADAS && tienePermiso("ver_notificaciones") && (
              <Link
                href="/notificaciones"
                className="relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
                aria-label={badgeCount > 0 ? `Avisos: ${badgeCount} sin ver` : "Avisos"}
              >
                <Bell className="h-4 w-4" />
                {settings.lowStockAlerts && badgeCount > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white">
                    {badgeCount > 99 ? "99+" : badgeCount}
                  </span>
                )}
              </Link>
            )}

            {/* El menú desplegable se arma recién en el navegador (antes, el mismo botón): así el servidor y el navegador
                dibujan lo mismo y no hay aviso de "hidratación" por el identificador interno del menú */}
            {!montado ? (
              <button
                    type="button"
                    className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-foreground ring-1 ring-border transition-colors hover:bg-accent/70"
                    aria-label={`Menú de usuario${nombreUsuario ? `: ${nombreUsuario}` : ""}`}
                  >
                    {iniciales(nombreUsuario)}
                  </button>
            ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-foreground ring-1 ring-border transition-colors hover:bg-accent/70"
                  aria-label={`Menú de usuario${nombreUsuario ? `: ${nombreUsuario}` : ""}`}
                >
                  {iniciales(nombreUsuario)}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 p-1">
                <div className="px-2 py-2">
                  <p className="truncate text-[13px] font-semibold">{nombreUsuario || "—"}</p>
                  <p className="truncate text-[12px] text-muted-foreground">{rolLabel}</p>
                  {auth.usuario && <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{auth.usuario.usuario}</p>}
                </div>
                <DropdownMenuSeparator />
                {auth.usuario?.esPlataforma && (
                  <DropdownMenuItem asChild>
                    <Link href="/plataforma" className={itemMenuCls}>
                      <Building2 /> Empresas clientes
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/config" className={itemMenuCls}>
                    <CircleUser /> Mi perfil y preferencias
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className={itemMenuCls}>
                    <SunMoon /> Tema
                    <ChevronRight className="ml-auto" />
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-40 p-1">
                    {TEMAS.map((t) => (
                      <DropdownMenuItem key={t.valor} onSelect={(e) => { e.preventDefault(); setSetting("tema", t.valor); }} className={itemMenuCls}>
                        <t.icon /> {t.label}
                        {settings.tema === t.valor && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                {!auth.usuario?.sinLogin && (
                  <>
                    <DropdownMenuItem asChild>
                      <Link href="/cambiar-password" className={itemMenuCls}>
                        <KeyRound /> Cambiar contraseña
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={salir} className={cn(itemMenuCls, "text-destructive focus:text-destructive")}>
                      <LogOut /> Cerrar sesión
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            )}

          </div>
        </div>
      </header>

      {/* Barra inferior del celular (como una app): accesos del rol + Menú */}
      <nav
        aria-label="Accesos"
        className="fixed inset-x-0 bottom-0 z-40 select-none border-t border-border bg-sidebar/95 backdrop-blur supports-[backdrop-filter]:bg-sidebar/85 lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="mx-auto flex h-14 max-w-lg items-stretch px-1">
          {accesosMovil.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              onTouchStart={() => precargar(a.href)}
              aria-current={a.activo ? "page" : undefined}
              className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-1"
              // Las pestañas con nombre largo (Transferencias, Solicitudes) toman un poco más de ancho para no cortarse
              style={{ flexGrow: a.label.length > 9 ? 1.5 : 1 }}
            >
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200", a.activo ? "bg-primary/15 text-primary" : "text-muted-foreground group-active:bg-accent")}>
                <a.icon className="h-[19px] w-[19px]" strokeWidth={a.activo ? 2.2 : 1.8} />
              </span>
              <span className={cn("max-w-full truncate px-0.5 text-[10.5px] font-medium leading-none", a.activo ? "text-foreground" : "text-muted-foreground")}>{a.label}</span>
            </Link>
          ))}
          <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Abrir menú" className="group flex min-w-0 flex-1 flex-col items-center justify-center gap-1">
            <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200", drawerOpen ? "bg-primary/15 text-primary" : "text-muted-foreground group-active:bg-accent")}>
              <Menu className="h-[19px] w-[19px]" strokeWidth={1.8} />
            </span>
            <span className="text-[10.5px] font-medium leading-none text-muted-foreground">Menú</span>
          </button>
        </div>
      </nav>

      {/* Menú lateral móvil */}
      {drawerOpen && (
        <>
          <div className="fixed inset-0 z-[90] bg-black/50 anim-overlay-in lg:hidden" onClick={() => setDrawerOpen(false)} />
          <aside
            className="fixed left-0 top-0 z-[100] flex h-full w-[300px] max-w-[85vw] flex-col border-r border-border bg-background shadow-xl anim-drawer-in lg:hidden"
            style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
            aria-label="Menú"
            onTouchStart={(e) => { toqueX.current = e.touches[0]?.clientX ?? null; }}
            onTouchMove={(e) => {
              const x = e.touches[0]?.clientX;
              if (toqueX.current !== null && x !== undefined && x - toqueX.current < -70) { toqueX.current = null; setDrawerOpen(false); }
            }}
            onTouchEnd={() => { toqueX.current = null; }}
          >
            <div className="flex h-12 items-center justify-between border-b border-border px-3">
              <PirwaMark />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                aria-label="Cerrar menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex items-center gap-3 border-b border-border px-4 py-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-[12px] font-semibold ring-1 ring-border">
                {iniciales(nombreUsuario)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold">{nombreUsuario}</p>
                <p className="truncate text-[12px] text-muted-foreground">{rolLabel}</p>
              </div>
            </div>
            <nav className="flex-1 overflow-y-auto overscroll-contain scroll-thin px-2 py-2">
              {visibles.map((s) => (
                <div key={s.label} className="mb-2">
                  {!s.item && <p className="px-2 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">{s.label}</p>}
                  {(s.item ? [s.item] : s.grupos!.flatMap((g) => g.items)).map((i) => {
                    const activo = ubicar(pathname).item?.href === i.href;
                    return (
                      <Link
                        key={i.href}
                        href={i.href}
                        onTouchStart={() => precargar(i.href)}
                        onClick={() => setDrawerOpen(false)}
                        className={cn(
                          "flex items-center gap-3 rounded-md px-2.5 py-2 text-[14px] font-medium transition-colors",
                          activo ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                        )}
                      >
                        <i.icon className="h-4 w-4" />
                        {i.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="flex gap-1 border-t border-border p-2" style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 8px)" }}>
              {TEMAS.map((t) => (
                <button
                  key={t.valor}
                  type="button"
                  onClick={() => setSetting("tema", t.valor)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-[12px] font-medium",
                    settings.tema === t.valor ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60",
                  )}
                >
                  <t.icon className="h-3.5 w-3.5" /> {t.label}
                </button>
              ))}
            </div>
            {!auth.usuario?.sinLogin && (
              <button type="button" onClick={salir} className="flex items-center gap-2 border-t border-border px-4 py-3 text-[13px] font-medium text-destructive">
                <LogOut className="h-4 w-4" /> Cerrar sesión
              </button>
            )}
          </aside>
        </>
      )}
    </>
  );
}

/** Logo de la barra: la caja naranja salta al cambiar de pantalla, al tocarlo (en el celular no hay "pasar el mouse")
 *  y cada 25 s mientras la pestaña está a la vista, para que la marca se note sin molestar. */
function LogoInteractivo() {
  const pathname = usePathname();
  const [salto, setSalto] = useState(0);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    const t = setTimeout(() => setSalto((x) => x + 1), 0);
    return () => clearTimeout(t);
  }, [pathname]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") setSalto((x) => x + 1); }, 25_000);
    return () => clearInterval(id);
  }, []);
  return <span onPointerDown={() => setSalto((x) => x + 1)}><PirwaMark salto={salto} /></span>;
}

function ItemDesplegable({ item, activo, onElegir }: { item: ItemNav; activo: boolean; onElegir: () => void }) {
  return (
    <Link
      href={item.href}
      onClick={onElegir}
      role="menuitem"
      aria-current={activo ? "page" : undefined}
      className={cn(
        "flex items-start gap-2.5 rounded-md px-2 py-1.5 transition-colors",
        activo ? "bg-primary/12 text-foreground" : "text-foreground/90 hover:bg-accent",
      )}
    >
      <item.icon className={cn("mt-0.5 h-4 w-4 shrink-0", activo ? "text-primary" : "text-muted-foreground")} />
      <span className="min-w-0">
        <span className="block text-[13px] font-medium leading-5">{item.label}</span>
        {item.desc && <span className="block text-[11.5px] leading-4 text-muted-foreground">{item.desc}</span>}
      </span>
    </Link>
  );
}
