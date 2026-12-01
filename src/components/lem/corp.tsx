"use client";
// Kit de componentes corporativos de LEMCORP WMS:
// PageHeader · Panel · StatusPill · Field · KpiCard · DataTable (orden, columnas, paginación).
import { EsqueletoFilas } from "@/components/lem/esqueleto";
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Columns3, Download, Info, Search,
} from "lucide-react";
import { descargarCsv } from "@/lib/documentos-meta";
import { cn } from "@/lib/utils";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// ─────────── Cabecera de página ───────────
export function PageHeader({
  title, description, icon: Icon, actions, badge, className,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  actions?: ReactNode;
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-foreground">
          {Icon && <Icon className="h-[18px] w-[18px] text-muted-foreground" />}
          <span className="truncate">{title}</span>
          {badge}
        </h1>
        {description && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Contenedor estándar de página (márgenes laterales coherentes con las migas). */
export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-4 pb-8 pt-3 sm:px-6 lg:px-8", className)}>{children}</div>;
}

// ─────────── Panel ───────────
export function Panel({
  title, info, actions, children, className, bodyClassName, flush,
}: {
  title?: ReactNode;
  info?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Sin padding interior (tablas a sangre) */
  flush?: boolean;
}) {
  return (
    <section className={cn("rounded-lg border border-border bg-card text-card-foreground", className)}>
      {(title || actions) && (
        <header className="flex min-h-11 items-center justify-between gap-2 border-b border-border px-4 py-2">
          <h2 className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
            {info && (
              <span title={info} className="cursor-help">
                <Info className="h-3.5 w-3.5 opacity-70" />
              </span>
            )}
          </h2>
          {actions && <div className="flex items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cn(!flush && "p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

// ─────────── Estado ───────────
export type Tono = "ok" | "warn" | "info" | "danger" | "neutral" | "primary" | "violet";
const TONOS: Record<Tono, string> = {
  ok: "bg-ok/15 text-ok ring-ok/25",
  warn: "bg-warn/15 text-warn ring-warn/25",
  info: "bg-info/15 text-info ring-info/25",
  danger: "bg-danger/15 text-danger ring-danger/25",
  neutral: "bg-muted text-muted-foreground ring-border",
  primary: "bg-primary/15 text-primary ring-primary/25",
  violet: "bg-chart-4/15 text-chart-4 ring-chart-4/25",
};

export function StatusPill({ tone = "neutral", children, dot, className }: { tone?: Tono; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold leading-4 ring-1 ring-inset", TONOS[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

// ─────────── Campo de formulario ───────────
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="block text-[11.5px] font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11.5px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const selectCorp =
  "h-9 w-full rounded-md border border-input bg-background px-2.5 text-[13px] text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/15 disabled:opacity-50";

// ─────────── KPI ───────────
export function KpiCard({
  label, value, sub, info, accent, icon: Icon, className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  info?: string;
  accent?: "primary" | "ok" | "warn" | "danger";
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  // Sobrio: sin barras de color; el acento solo tiñe el ícono
  const tinte = { primary: "text-primary", ok: "text-ok", warn: "text-warn", danger: "text-danger" }[accent ?? "primary"];
  return (
    <div className={cn("relative overflow-hidden rounded-lg border border-border bg-card p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
          {info && <span title={info} className="cursor-help"><Info className="h-3.5 w-3.5 opacity-70" /></span>}
        </p>
        {Icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent">
            <Icon className={cn("h-4 w-4", accent ? tinte : "text-muted-foreground")} />
          </span>
        )}
      </div>
      <p className="mt-2 text-[22px] font-semibold leading-none tracking-tight tabular-nums">{value}</p>
      {sub && <div className="mt-1.5 text-[11.5px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

// ─────────── Tabla de datos ───────────
export interface Columna<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Valor para ordenar; si falta, la columna no es ordenable */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "left" | "right" | "center";
  className?: string;
  /** Se puede ocultar desde el selector de columnas (por defecto sí) */
  hideable?: boolean;
  /** Oculta por defecto */
  hidden?: boolean;
  /** Valor al exportar a Excel (si falta se usa sortValue; sin ninguno, la columna no se exporta) */
  exportValue?: (row: T) => string | number | null | undefined;
  /** Título de la columna al exportar (si `header` no es texto) */
  exportHeader?: string;
}

export function DataTable<T>({
  columns, rows, getRowId, onRowClick, search, toolbar, emptyMessage = "Sin registros", pageSizes = [25, 50, 100],
  defaultSort, dense, className, loading, seleccion, exportar,
}: {
  columns: Columna<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  search?: { placeholder: string; match: (row: T, q: string) => boolean };
  toolbar?: ReactNode;
  emptyMessage?: ReactNode;
  pageSizes?: number[];
  defaultSort?: { id: string; dir: "asc" | "desc" };
  dense?: boolean;
  className?: string;
  loading?: boolean;
  /** Selección múltiple de filas (casillas a la izquierda) */
  seleccion?: { ids: Set<string>; onChange: (ids: Set<string>) => void };
  /** Nombre del archivo: muestra "Exportar" y baja a Excel (CSV) lo que se ve (búsqueda, orden y columnas visibles) */
  exportar?: string;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(defaultSort ?? null);
  const [ocultas, setOcultas] = useState<Set<string>>(() => new Set(columns.filter((c) => c.hidden).map((c) => c.id)));
  const [size, setSize] = useState(pageSizes[0]);
  const [page, setPage] = useState(0);

  const visibles = columns.filter((c) => !ocultas.has(c.id));

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t && search ? rows.filter((r) => search.match(r, t)) : rows;
  }, [rows, q, search]);

  const ordenadas = useMemo(() => {
    if (!sort) return filtradas;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.sortValue) return filtradas;
    const f = col.sortValue;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtradas].sort((a, b) => {
      const va = f(a), vb = f(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "es", { numeric: true })) * dir;
    });
  }, [filtradas, sort, columns]);

  const paginas = Math.max(1, Math.ceil(ordenadas.length / size));
  const pag = Math.min(page, paginas - 1);
  const pagina = ordenadas.slice(pag * size, pag * size + size);
  const desde = ordenadas.length ? pag * size + 1 : 0;
  const hasta = Math.min(ordenadas.length, (pag + 1) * size);

  const alternarOrden = (id: string) => {
    setSort((s) => (s?.id !== id ? { id, dir: "asc" } : s.dir === "asc" ? { id, dir: "desc" } : null));
    setPage(0);
  };

  const descargar = () => {
    const cols = visibles
      .map((c) => ({ c, titulo: c.exportHeader ?? (typeof c.header === "string" ? c.header : ""), valor: c.exportValue ?? c.sortValue }))
      .filter((x): x is { c: Columna<T>; titulo: string; valor: NonNullable<Columna<T>["sortValue"]> } => !!x.valor && !!x.titulo);
    const fecha = new Date().toISOString().slice(0, 10);
    descargarCsv(`${exportar}-${fecha}.csv`, cols.map((x) => x.titulo), ordenadas.map((r) => cols.map((x) => x.valor(r))));
  };

  const alinear = (a?: string) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");
  const btnPag = "flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

  return (
    <div className={cn("flex min-w-0 flex-col rounded-lg border border-border bg-card", className)}>
      {(search || toolbar || exportar || columns.some((c) => c.hideable !== false)) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
          {search && (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => { setQ(e.target.value); setPage(0); }}
                placeholder={search.placeholder}
                className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/15"
                aria-label={search.placeholder}
              />
            </div>
          )}
          {toolbar}
          {exportar && (
            <button
              type="button" onClick={descargar} disabled={!ordenadas.length}
              className="ml-auto flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12.5px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
              title="Bajar a Excel lo que se ve (búsqueda y orden incluidos)"
            >
              <Download className="h-4 w-4" /><span className="hidden sm:inline">Exportar</span>
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={cn(exportar ? "" : "ml-auto", "flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-foreground")} aria-label="Columnas visibles">
                <Columns3 className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">Columnas</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {columns.filter((c) => c.hideable !== false).map((c) => (
                <DropdownMenuCheckboxItem
                  key={c.id}
                  checked={!ocultas.has(c.id)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(v) => setOcultas((s) => { const n = new Set(s); if (v) n.delete(c.id); else n.add(c.id); return n; })}
                  className="text-[13px]"
                >
                  {c.header}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead className="bg-surface">
            <tr className="border-b border-border">
              {seleccion && (
                <th scope="col" className="w-9 px-3">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todos los de esta página"
                    checked={pagina.length > 0 && pagina.every((r) => seleccion.ids.has(getRowId(r)))}
                    onChange={(e) => {
                      const n = new Set(seleccion.ids);
                      for (const r of pagina) { if (e.target.checked) n.add(getRowId(r)); else n.delete(getRowId(r)); }
                      seleccion.onChange(n);
                    }}
                  />
                </th>
              )}
              {visibles.map((c) => {
                const activo = sort?.id === c.id;
                return (
                  <th key={c.id} scope="col" className={cn("h-9 whitespace-nowrap px-3 text-[11.5px] font-semibold text-muted-foreground", alinear(c.align), c.className)}>
                    {c.sortValue ? (
                      <button
                        type="button"
                        onClick={() => alternarOrden(c.id)}
                        className={cn("inline-flex items-center gap-1 hover:text-foreground", activo && "text-foreground", c.align === "right" && "flex-row-reverse")}
                        aria-label={`Ordenar por ${typeof c.header === "string" ? c.header : c.id}`}
                      >
                        {c.header}
                        {activo ? (sort!.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                      </button>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <EsqueletoFilas columnas={visibles.length + (seleccion ? 1 : 0)} filas={Math.min(size, 8)} dense={dense} />
            ) : pagina.length === 0 ? (
              <tr><td colSpan={visibles.length + (seleccion ? 1 : 0)} className="px-3 py-10 text-center text-muted-foreground">{q ? "Sin resultados para la búsqueda" : emptyMessage}</td></tr>
            ) : (
              pagina.map((r) => (
                <tr
                  key={getRowId(r)}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn(
                    "anim-aparecer border-b border-border/70 transition-colors last:border-0 hover:bg-accent/40",
                    onRowClick && "cursor-pointer",
                    seleccion?.ids.has(getRowId(r)) && "bg-primary/8",
                  )}
                >
                  {seleccion && (
                    <td className="w-9 px-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label="Seleccionar fila"
                        checked={seleccion.ids.has(getRowId(r))}
                        onChange={(e) => {
                          const n = new Set(seleccion.ids);
                          if (e.target.checked) n.add(getRowId(r)); else n.delete(getRowId(r));
                          seleccion.onChange(n);
                        }}
                      />
                    </td>
                  )}
                  {visibles.map((c) => (
                    <td key={c.id} className={cn("px-3 align-middle", dense ? "py-1.5" : "py-2", alinear(c.align), c.className)}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-[12px] text-muted-foreground">
        <span className="tabular-nums">
          {desde}–{hasta} de {ordenadas.length.toLocaleString("es-PE")} registro(s)
        </span>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5">
            Filas
            <select
              value={size}
              onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }}
              className="h-7 rounded-md border border-input bg-background px-1.5 text-[12px] text-foreground outline-none"
            >
              {pageSizes.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <span className="tabular-nums">Pág. {pag + 1} de {paginas}</span>
          <div className="flex items-center gap-1">
            <button type="button" className={btnPag} onClick={() => setPage(0)} disabled={pag === 0} aria-label="Primera página"><ChevronsLeft className="h-3.5 w-3.5" /></button>
            <button type="button" className={btnPag} onClick={() => setPage(pag - 1)} disabled={pag === 0} aria-label="Página anterior"><ChevronLeft className="h-3.5 w-3.5" /></button>
            <button type="button" className={btnPag} onClick={() => setPage(pag + 1)} disabled={pag >= paginas - 1} aria-label="Página siguiente"><ChevronRight className="h-3.5 w-3.5" /></button>
            <button type="button" className={btnPag} onClick={() => setPage(paginas - 1)} disabled={pag >= paginas - 1} aria-label="Última página"><ChevronsRight className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Avatar de iniciales para columnas "Responsable". */
export function AvatarIniciales({ nombre, className }: { nombre: string; className?: string }) {
  const p = nombre.trim().split(/\s+/);
  const ini = ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "·";
  return (
    <span className={cn("inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-[9.5px] font-bold text-primary", className)}>
      {ini}
    </span>
  );
}
