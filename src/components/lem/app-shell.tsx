"use client";

import { useState, useEffect, useCallback, useContext, createContext, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SyncProvider } from "@/components/lem/sync-provider";
import { Navbar } from "@/components/lem/navbar";
import { Breadcrumbs } from "@/components/lem/breadcrumbs";
import { Footer } from "@/components/lem/footer";
import { useAuth } from "@/components/lem/auth-provider";
import { NotificationStack } from "@/components/lem/notification-stack";
import { ScrollToTop } from "@/components/lem/scroll-to-top";
import { AlanaSidebar } from "@/components/lem/alana-sidebar";
import { SplashPirwa } from "@/components/lem/splash-pirwa";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Sparkles, Copy, ClipboardPaste, CheckSquare, X, Brain, FileText, Send,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { MOSTRAR_HEREDADAS } from "@/lib/navegacion";

interface AppShellProps {
  children: React.ReactNode;
  isChat?: boolean;
}

// El marco (barra superior, Alana, menú del clic derecho) vive en el layout raíz y NO se vuelve a
// montar al cambiar de pantalla: así el menú queda fijo y el cambio de página es inmediato.
// Las páginas siguen envolviéndose en <AppShell>; dentro del marco, AppShell solo pinta su contenido.
const MarcoContext = createContext(false);

/** Pantallas que se pintan sin el marco (públicas, acceso y pantallas antiguas con su propio marco). */
const SIN_MARCO = ["/inicio", "/login", "/cambiar-password", "/terminos", "/privacidad", "/dashboard"];
export function sinMarco(ruta: string) {
  return SIN_MARCO.some((r) => ruta === r || ruta.startsWith(r + "/")) || ruta.startsWith("/series/");
}

/** Se usa una sola vez, en el layout raíz. */
export function MarcoApp({ children }: { children: React.ReactNode }) {
  const ruta = usePathname() ?? "/";
  if (sinMarco(ruta)) return <>{children}</>;
  return (
    <MarcoContext.Provider value={true}>
      <Marco isChat={ruta === "/ia"}>{children}</Marco>
    </MarcoContext.Provider>
  );
}

export function AppShell({ children, isChat = false }: AppShellProps) {
  const dentroDelMarco = useContext(MarcoContext);
  if (dentroDelMarco) return <>{children}</>;
  return <Marco isChat={isChat}>{children}</Marco>;
}

interface ContextMenuState {
  x: number;
  y: number;
  visible: boolean;
}

function Marco({ children, isChat = false }: AppShellProps) {
  const router = useRouter();
  const ruta = usePathname();
  const mainRef = useRef<HTMLElement>(null);
  const paginaRef = useRef<HTMLDivElement>(null);
  // El contenedor con scroll ya no se vuelve a crear: al cambiar de pantalla se vuelve arriba
  // y se repite la entrada corta de la página (sin volver a montar nada).
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    const el = paginaRef.current;
    if (!el) return;
    el.classList.remove("anim-page-enter");
    void el.offsetWidth; // fuerza a reiniciar la animación
    el.classList.add("anim-page-enter");
  }, [ruta]);
  // La barra inferior resume datos del sistema anterior: el técnico no la ve
  const auth = useAuth();
  const esTecnico = auth.usuario?.rol === "TECNICO";
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState>({ x: 0, y: 0, visible: false });
  const [alanaOpen, setAlanaOpen] = useState(false);
  const [alanaSelectedText, setAlanaSelectedText] = useState("");
  const [alanaPageContext, setAlanaPageContext] = useState("");

  // Bloquear click derecho nativo del navegador y mostrar menú propio
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      // En campos de texto se deja el menú normal del navegador (copiar, pegar, corrector…)
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      e.stopPropagation();
      setCtxMenu({ x: e.clientX, y: e.clientY, visible: true });
      return false;
    };

    document.addEventListener("contextmenu", handleContextMenu);
    return () => document.removeEventListener("contextmenu", handleContextMenu);
  }, []);

  // Cerrar menú al hacer click en cualquier lado
  useEffect(() => {
    if (!ctxMenu.visible) return;
    const handleClick = () => setCtxMenu((s) => ({ ...s, visible: false }));
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCtxMenu((s) => ({ ...s, visible: false }));
    };
    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("click", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [ctxMenu.visible]);

  const copySelection = useCallback(async () => {
    const selection = window.getSelection()?.toString() || "";
    if (selection) {
      try { await navigator.clipboard.writeText(selection); } catch {}
    }
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, []);

  const pasteFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        // Pegar en el elemento con focus o en un input activo
        const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
        if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
          const start = active.selectionStart ?? active.value.length;
          const end = active.selectionEnd ?? active.value.length;
          active.value = active.value.slice(0, start) + text + active.value.slice(end);
          active.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }
    } catch {}
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, []);

  const selectAll = useCallback(() => {
    window.getSelection()?.selectAllChildren(document.body);
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, []);

  const goToIA = useCallback(() => {
    router.push("/ia");
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, [router]);

  // Abrir Alana como sidebar con el texto seleccionado y contexto de la página
  const askAlana = useCallback(() => {
    const selection = window.getSelection()?.toString() || "";
    const path = window.location.pathname;
    const pageNames: Record<string, string> = {
      "/": "Dashboard",
      "/inventario": "Inventario",
      "/equipos": "Equipos y series",
      "/cuadre": "Cuadre por técnico",
      "/retirados": "Equipos por devolver",
      "/herramientas": "Herramientas y EPP",
      "/consumo": "Consumo por SOT",
      "/valorizado": "Stock valorizado",
      "/puesta-a-punto": "Puesta a punto",
      "/plataforma": "Empresas clientes",
      "/primeros-pasos": "Primeros pasos",
      "/historial": "Historial de cambios",
      "/asistencia": "Mi asistencia",
      "/personal": "Asistencia del equipo",
      "/personal/horarios": "Horarios por rol",
      "/personal/justificaciones": "Justificaciones",
      "/tareas": "Tareas",
      "/seguridad": "Seguridad",
      "/equipos-anterior": "Equipos (sistema anterior)",
      "/series": "Series",
      "/despachos": "Despachos",
      "/pistolear": "Pistolear",
      "/horario": "Horario",
      "/bloc": "Bloc de notas",
      "/recepciones": "Recepciones",
      "/transferencias": "Transferencias",
      "/precios": "Precios",
      "/kpis": "KPIs",
      "/reportes": "Reportes",
      "/empresa": "Empresas",
    };
    setAlanaSelectedText(selection);
    setAlanaPageContext(pageNames[path] || path);
    setAlanaOpen(true);
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, []);

  const goToBloc = useCallback(() => {
    router.push("/bloc");
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, [router]);

  const goToReportes = useCallback(() => {
    router.push("/reportes");
    setCtxMenu((s) => ({ ...s, visible: false }));
  }, [router]);

  return (
    <SyncProvider>
      <div className="flex h-dvh flex-col bg-background text-foreground">
        <Navbar />
        {/* Wrapper horizontal: main + sidebar al lado (el sidebar EMPUJA el contenido, no se encima) */}
        <div className="flex flex-1 overflow-hidden">
          <main ref={mainRef} className={cn("relative flex-1", isChat ? "overflow-hidden pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0" : "overflow-auto scroll-thin [scrollbar-gutter:stable]")}>
            {isChat ? (
              children
            ) : (
              <div className="min-h-full pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
                <Breadcrumbs />
                <div ref={paginaRef} className="anim-page-enter">{children}</div>
              </div>
            )}
          </main>
          {/* Sidebar de Alana — ocupa espacio a la derecha, empuja el main */}
          <AlanaSidebar
            open={alanaOpen}
            onClose={() => setAlanaOpen(false)}
            selectedText={alanaSelectedText}
            pageContext={alanaPageContext}
          />
        </div>
        {!isChat && !esTecnico && MOSTRAR_HEREDADAS && <Footer />}
        <NotificationStack />
        <ScrollToTop />
        <SplashPirwa listo={!auth.cargando} />


      </div>

      {/* Menú contextual personalizado (reemplaza click derecho del browser) */}
      {ctxMenu.visible && (
        <div
          className="fixed z-[200] min-w-[200px] rounded-lg border border-border bg-card shadow-lg overflow-hidden anim-fade-in"
          style={{ left: Math.min(ctxMenu.x, window.innerWidth - 220), top: Math.min(ctxMenu.y, window.innerHeight - 300) }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="border-b border-border bg-muted/30 px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Menú del Sistema</p>
          </div>
          <div className="py-1">
            <button
              onClick={askAlana}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] text-foreground hover:bg-muted transition-colors"
            >
              <Sparkles className="h-4 w-4 text-primary" strokeWidth={1.5} />
              Preguntar a Alana
            </button>
            <button
              onClick={copySelection}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] text-foreground hover:bg-muted transition-colors"
            >
              <Copy className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
              Copiar selección
            </button>
            <button
              onClick={pasteFromClipboard}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] text-foreground hover:bg-muted transition-colors"
            >
              <ClipboardPaste className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
              Pegar
            </button>
            <button
              onClick={selectAll}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] text-foreground hover:bg-muted transition-colors"
            >
              <CheckSquare className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
              Seleccionar todo
            </button>
            {MOSTRAR_HEREDADAS && (<>
            <div className="my-1 border-t border-border" />
            <button
              onClick={goToBloc}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] text-foreground hover:bg-muted transition-colors"
            >
              <FileText className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
              Ir a Bloc de notas
            </button>
            <button
              onClick={goToReportes}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-[12px] text-foreground hover:bg-muted transition-colors"
            >
              <Brain className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
              Ir a Reportes
            </button>
            </>)}
          </div>
          <div className="border-t border-border bg-muted/20 px-3 py-1.5">
            <button
              onClick={() => setCtxMenu((s) => ({ ...s, visible: false }))}
              className="flex w-full items-center justify-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" strokeWidth={1.5} /> Cerrar
            </button>
          </div>
        </div>
      )}
    </SyncProvider>
  );
}
