"use client";
// Piezas de la interfaz REAL de LEMCORP para las réplicas de la portada: mismas clases y tokens de color
// que el sistema (navbar, migas, campos, avisos, tablas, diálogos y el celular del técnico).
// Son estáticas (sin datos ni llamadas) y llevan clases sin prefijos responsive: se dibujan a un tamaño
// fijo y luego se escalan, así que no deben cambiar según el ancho de la pantalla de quien visita.
import { BarChart3, Bell, Building2, ChevronDown, ChevronRight, ChevronsUpDown, ClipboardList, Gauge, Home, Menu, Search, Warehouse } from "lucide-react";
import { LemcorpMark } from "@/components/lem/lemcorp-mark";
import { StatusPill } from "@/components/lem/corp";
import { cn } from "@/lib/utils";

/** Atributo para que el cursor del tutorial encuentre un elemento. */
export const tut = (clave: string) => ({ "data-tut": clave });

const MENU = ["Dashboard", "Inventario", "Operaciones", "Maestros", "Reportes", "Sistema"];
const CON_SUBMENU = new Set(["Operaciones", "Maestros", "Reportes", "Sistema"]);

/** Barra superior de escritorio, igual que la del sistema. */
export function BarraSistema({ activo, menuAbierto, iniciales = "LG" }: { activo?: string; menuAbierto?: "Reportes"; iniciales?: string }) {
  return (
    <header className="relative z-20 border-b border-border bg-background/95">
      <div className="flex h-12 items-center gap-2 px-5">
        <span className="mr-3 flex shrink-0 items-center"><LemcorpMark /></span>
        <nav className="flex items-center gap-0.5">
          {MENU.map((m) => (
            <span
              key={m}
              {...tut(`nav-${m.toLowerCase()}`)}
              className={cn(
                "flex h-8 items-center gap-1 rounded-md px-2.5 text-[13px] font-medium",
                activo === m || menuAbierto === m ? "bg-accent text-foreground" : "text-muted-foreground",
              )}
            >
              {m}
              {CON_SUBMENU.has(m) && <ChevronDown className={cn("h-3.5 w-3.5 opacity-60 transition-transform duration-200", menuAbierto === m && "rotate-180")} />}
            </span>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <div className="flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12px] font-medium text-muted-foreground">
            <Building2 className="h-3.5 w-3.5 shrink-0" /> DEMO TELECOM
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground"><Bell className="h-4 w-4" /></span>
          <span className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-foreground ring-1 ring-border">{iniciales}</span>
        </div>
      </div>
      {menuAbierto === "Reportes" && (
        <div className="absolute left-[392px] top-full z-50 pt-1.5" style={{ animation: "auth-entrada .2s ease-out both" }}>
          <div className="min-w-[240px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg">
            {([
              [Warehouse, "Stock", "Centros de distribución y cuadrillas", "menu-stock"],
              [BarChart3, "Reportes", "", "menu-reportes"],
              [Gauge, "KPIs", "", "menu-kpis"],
              [ClipboardList, "Reporte semanal", "", "menu-semanal"],
              [Bell, "Alertas de stock", "", "menu-alertas"],
            ] as const).map(([Icono, t, d, k]) => (
              <div key={k} {...tut(k)} className={cn("flex items-start gap-2.5 rounded-md px-2 py-1.5", k === "menu-stock" ? "bg-accent text-foreground" : "text-foreground/90")}>
                <Icono className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-5">{t}</span>
                  {d && <span className="block text-[11.5px] leading-4 text-muted-foreground">{d}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}

/** Migas de pan bajo la barra. */
export function Migas({ items, className }: { items: string[]; className?: string }) {
  return (
    <nav className={cn("flex items-center gap-1 px-8 pt-3 text-[12px] text-muted-foreground", className)}>
      <Home className="h-3.5 w-3.5" />
      {items.map((m, i) => (
        <span key={m} className="flex items-center gap-1">
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          <span className={i === items.length - 1 ? "font-medium text-foreground" : undefined}>{m}</span>
        </span>
      ))}
    </nav>
  );
}

/** Campo de formulario (etiqueta + control), con el aspecto de los inputs, selects y combos del sistema. */
export function Campo({
  label, req, valor, placeholder, tipo = "input", mono, deshabilitado, resaltar, clave, className,
}: {
  label: string; req?: boolean; valor?: string; placeholder?: string; tipo?: "input" | "select" | "combo";
  mono?: boolean; deshabilitado?: boolean; resaltar?: boolean; clave?: string; className?: string;
}) {
  const icono = tipo === "combo" ? <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" /> : tipo === "select" ? <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" /> : null;
  return (
    <div className={cn("block space-y-1", className)}>
      <span className="block text-[11.5px] font-medium text-muted-foreground">{label}{req && <span className="text-danger"> *</span>}</span>
      <div
        {...(clave ? tut(clave) : {})}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input text-[13px] transition-[box-shadow,border-color,opacity] duration-300",
          tipo === "input" ? "bg-input/30 px-3 shadow-xs" : "bg-background px-2.5",
          deshabilitado && "opacity-50",
          resaltar && "border-ring ring-2 ring-ring/30",
          mono && "font-mono",
        )}
      >
        <span className={cn("truncate", !valor && "text-muted-foreground")}>{valor || placeholder || (tipo === "input" ? "" : "Seleccionar…")}</span>
        {icono}
      </div>
    </div>
  );
}

/** Lista desplegable de un combo abierto (con buscador), como la del sistema. */
export function ComboAbierto({ opciones, elegida, className }: { opciones: { valor: string; label: string; sub?: string }[]; elegida?: string; className?: string }) {
  return (
    <div className={cn("absolute z-40 min-w-[240px] rounded-md border border-border bg-popover p-0 text-popover-foreground shadow-lg", className)} style={{ animation: "auth-entrada .18s ease-out both" }}>
      <div className="flex items-center gap-2 border-b border-border px-2.5">
        <Search className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="flex h-9 items-center text-[13px] text-muted-foreground">Buscar…</span>
      </div>
      <ul className="p-1">
        {opciones.map((o) => (
          <li key={o.valor} {...tut(`op-${o.valor}`)} className={cn("flex items-center justify-between gap-2 rounded px-2 py-1.5 text-[13px]", elegida === o.valor && "bg-accent")}>
            <span>{o.label}</span>
            {o.sub && <span className="font-mono text-[11px] text-muted-foreground">{o.sub}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Aviso de estado bajo el título (mismo color por estado que en el sistema). */
export function Aviso({ tono, children, className }: { tono: "ok" | "warn" | "info" | "neutral" | "danger"; children: React.ReactNode; className?: string }) {
  const t = {
    ok: "border-ok/30 bg-ok/10",
    warn: "border-warn/30 bg-warn/10",
    info: "border-info/30 bg-info/10",
    danger: "border-danger/30 bg-danger/10",
    neutral: "border-border bg-muted/40",
  }[tono];
  return <div key={String(children)} className={cn("mb-3 rounded-md border px-3 py-2 text-[12.5px]", t, className)} style={{ animation: "auth-entrada .3s ease-out both" }}>{children}</div>;
}

/** Tabla con el mismo aspecto que DataTable (cabecera, filas densas y pie de paginación). */
export interface Columna<T> { id: string; header: string; right?: boolean; ancho?: string; cell: (f: T) => React.ReactNode }
export function Tabla<T>({ columnas, filas, clave, toolbar, filaClave, resaltar }: {
  columnas: Columna<T>[]; filas: T[]; clave: (f: T) => string; toolbar?: React.ReactNode; filaClave?: (f: T) => string | undefined; resaltar?: (f: T) => boolean;
}) {
  return (
    <div className="rounded-lg border border-border bg-card text-card-foreground">
      {toolbar && <div className="flex flex-wrap items-center gap-2 border-b border-border p-2.5">{toolbar}</div>}
      <table className="w-full border-collapse text-[13px]">
        <thead className="bg-surface">
          <tr className="border-b border-border">
            <th className="w-9 px-3"><span className="block h-3.5 w-3.5 rounded-[3px] border border-input" /></th>
            {columnas.map((c) => (
              <th key={c.id} style={c.ancho ? { width: c.ancho } : undefined} className={cn("h-9 whitespace-nowrap px-3 text-[11.5px] font-semibold text-muted-foreground", c.right ? "text-right" : "text-left")}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr
              key={clave(f)}
              {...(filaClave?.(f) ? tut(filaClave(f)!) : {})}
              className={cn("border-b border-border/70 transition-colors duration-500 last:border-0", resaltar?.(f) && "bg-primary/8")}
              style={{ animation: "auth-entrada .3s ease-out both" }}
            >
              <td className="w-9 px-3"><span className="block h-3.5 w-3.5 rounded-[3px] border border-input" /></td>
              {columnas.map((c) => <td key={c.id} className={cn("px-3 py-1.5 align-middle", c.right && "text-right")}>{c.cell(f)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-[12px] text-muted-foreground">
        <span className="tabular-nums">1–{filas.length} de {filas.length} registro(s)</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">Filas <span className="rounded-md border border-input bg-background px-1.5 py-0.5 text-foreground">50</span></span>
          <span className="tabular-nums">Pág. 1 de 1</span>
        </span>
      </div>
    </div>
  );
}

/** Diálogo de confirmación (AlertDialog del sistema) con su fondo oscurecido. */
export function Confirmacion({ titulo, texto, confirmar = "confirmar", movil }: { titulo: string; texto: string; confirmar?: string; movil?: boolean }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/50" style={{ animation: "auth-entrada .2s ease-out both" }}>
      <div className={cn("grid gap-4 rounded-lg border border-border bg-background p-6 shadow-lg", movil ? "mx-4 w-full" : "w-[460px]")}>
        <div className={cn("flex flex-col gap-2", movil ? "text-center" : "text-left")}>
          <p className="text-lg font-semibold">{titulo}</p>
          <p className="text-sm text-muted-foreground">{texto}</p>
        </div>
        <div className={cn("flex gap-2", movil ? "flex-col-reverse" : "flex-row justify-end")}>
          <span className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-4 text-sm font-medium shadow-xs dark:bg-input/30">Cancelar</span>
          <span {...tut(confirmar)} className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs">Confirmar</span>
        </div>
      </div>
    </div>
  );
}

/** Pastilla de estado del sistema (reexportada para las réplicas). */
export { StatusPill };

// ─────────── Celular ───────────

/** Marco de un teléfono moderno (bordes, isla, barra de estado e indicador de inicio). Pantalla de 390×844. */
export function Telefono({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative h-[868px] w-[414px] shrink-0 rounded-[64px] bg-[#0b0b0d] p-[12px] shadow-[0_40px_80px_-30px_rgba(0,0,0,.8),0_0_0_1.5px_#3a3a40,inset_0_0_0_1px_#1c1c20]", className)}>
      {/* Botones laterales */}
      <span className="absolute -left-[3px] top-[170px] h-[34px] w-[3px] rounded-l bg-[#2a2a2f]" />
      <span className="absolute -left-[3px] top-[230px] h-[62px] w-[3px] rounded-l bg-[#2a2a2f]" />
      <span className="absolute -left-[3px] top-[305px] h-[62px] w-[3px] rounded-l bg-[#2a2a2f]" />
      <span className="absolute -right-[3px] top-[250px] h-[96px] w-[3px] rounded-r bg-[#2a2a2f]" />
      <div className="relative h-full w-full overflow-hidden rounded-[52px] bg-background">
        {/* Barra de estado */}
        <div className="absolute inset-x-0 top-0 z-30 flex h-[50px] items-center justify-between bg-background px-8 pt-1 text-[15px] font-semibold text-foreground">
          <span>9:41</span>
          <span className="flex items-center gap-1.5">
            <svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><g fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></g></svg>
            <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path fill="currentColor" d="M8 2.3c2.3 0 4.4.9 6 2.4l1.2-1.3A10.3 10.3 0 0 0 8 .5C5.2.5 2.6 1.6.8 3.4L2 4.7a8.6 8.6 0 0 1 6-2.4Zm0 3.6c1.3 0 2.5.5 3.4 1.3l1.2-1.3A6.6 6.6 0 0 0 8 4.1c-1.8 0-3.4.7-4.6 1.8l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3Zm0 3.5c-.6 0-1.1.2-1.5.6L8 11.5l1.5-1.5c-.4-.4-.9-.6-1.5-.6Z" /></svg>
            <span className="relative flex h-[12px] w-[25px] items-center rounded-[4px] border border-current/40 p-[1.5px]"><span className="h-full w-[75%] rounded-[2px] bg-current" /><span className="absolute -right-[3px] h-[4px] w-[1.5px] rounded-r bg-current/50" /></span>
          </span>
        </div>
        {/* Isla */}
        <div className="absolute left-1/2 top-[11px] z-40 h-[34px] w-[122px] -translate-x-1/2 rounded-full bg-black" />
        <div className="absolute inset-0 pt-[50px]">{children}</div>
        {/* Indicador de inicio */}
        <div className="absolute bottom-[8px] left-1/2 z-30 h-[5px] w-[134px] -translate-x-1/2 rounded-full bg-foreground/80" />
      </div>
    </div>
  );
}

/** Barra superior del sistema en el celular (logo, avatar y menú). */
export function BarraMovil({ iniciales = "YP" }: { iniciales?: string }) {
  return (
    <header className="relative z-20 border-b border-border bg-background/95">
      <div className="flex h-12 items-center gap-2 px-3">
        <LemcorpMark />
        <div className="ml-auto flex items-center gap-1">
          <span className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground"><Bell className="h-4 w-4" /></span>
          <span className="ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-semibold ring-1 ring-border">{iniciales}</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-md"><Menu className="h-5 w-5" /></span>
        </div>
      </div>
    </header>
  );
}
