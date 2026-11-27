"use client";
// Réplicas en código de las pantallas reales de LEMCORP (Transferencia, Centros de Distribución, Stock de una
// cuadrilla, "Mis SOT" y la liquidación de una SOT) con datos de ejemplo de la empresa DEMO.
// Usan las mismas clases y tokens que el sistema, así que se ven igual que la app en modo oscuro.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft, Ban, BarChart3, Check, CheckCheck, ChevronRight, ClipboardList, Columns3, Download, Layers, LayoutGrid, List,
  MapPin, Package, PackagePlus, Plus, Printer, RotateCcw, ScanLine, Search, Send, Save, Trash2, Undo2, UserRound, Warehouse, Wrench, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Aviso, BarraMovil, BarraSistema, Campo, ComboAbierto, Confirmacion, Migas, StatusPill, Tabla, Telefono, tut, type Columna,
} from "@/components/lem/landing/sistema";

/** Dibuja su contenido a un tamaño fijo (ancho × alto) y lo escala para ocupar el ancho disponible. */
export function Escalar({ ancho, alto, children, className }: { ancho: number; alto: number; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setEscala(e.contentRect.width / ancho));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ancho]);
  return (
    <div ref={ref} className={cn("relative w-full overflow-hidden", className)} style={{ height: alto * escala }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: ancho, height: alto, transform: `scale(${escala})` }}>{children}</div>
    </div>
  );
}

/**
 * Contenido desplazable: lleva suavemente a la vista el elemento con data-tut={ancla}
 * (como si se hiciera scroll en la página). Sin ancla, queda arriba del todo.
 */
function Desplazable({ ancla, margen = 12, children, className }: { ancla?: string; margen?: number; children: React.ReactNode; className?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const interior = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const c = caja.current, i = interior.current;
    if (!c || !i) return;
    let y = 0;
    if (ancla) {
      let el = i.querySelector<HTMLElement>(`[data-tut="${ancla}"]`);
      while (el && el !== i) { y += el.offsetTop; el = el.offsetParent as HTMLElement | null; }
      y = Math.max(0, Math.min(y - margen, i.scrollHeight - c.clientHeight));
    }
    i.style.transform = `translateY(${-y}px)`;
  }, [ancla, margen]);
  return (
    <div ref={caja} className={cn("relative overflow-hidden", className)}>
      <div ref={interior} className="relative transition-transform duration-700 ease-[cubic-bezier(.4,0,.2,1)]">{children}</div>
    </div>
  );
}

const ROTULO = "text-[10px] font-semibold uppercase tracking-wider text-muted-foreground";

// ═════════════════════ Transferencia ═════════════════════

export type EstadoDoc = "NUEVO" | "BORRADOR" | "EN_REVISION" | "LISTO" | "HECHO";
const PILL_DOC: Record<EstadoDoc, ["neutral" | "warn" | "info" | "ok", string]> = {
  NUEVO: ["neutral", "Borrador"], BORRADOR: ["neutral", "Borrador"], EN_REVISION: ["warn", "En revisión"], LISTO: ["info", "Aprobado"], HECHO: ["ok", "Hecho"],
};
const STOCK_NORTE = [
  { sku: "DM-CAB-01", nombre: "Cable drop 1 hilo", stock: "1,100" },
  { sku: "DM-RJ45", nombre: "Conector RJ45", stock: "410" },
  { sku: "DM-CON-01", nombre: "Conector SC/APC", stock: "210" },
  { sku: "DM-ROS-01", nombre: "Roseta optica", stock: "70" },
  { sku: "DM-ONT-01", nombre: "ONT demo GPON", stock: "8", serie: true },
];
const CUADRILLAS_NORTE = [{ valor: "yola", label: "Yola Ponce", sub: "YPONCE" }, { valor: "marco", label: "Marco Salas", sub: "MSALAS" }, { valor: "rosa", label: "Rosa Medina", sub: "RMEDIN" }];

export interface EstadoTransferencia {
  estado: EstadoDoc;
  destino: boolean;
  comboDestino?: boolean;
  linea?: boolean;
  cantidad?: number;
  confirmar?: boolean;
  menuReportes?: boolean;
  resaltar?: string;
}

export function PantallaTransferencia({ estado, destino, comboDestino, linea, cantidad = 10, confirmar, menuReportes, resaltar }: EstadoTransferencia) {
  const editable = estado === "NUEVO" || estado === "BORRADOR";
  const conPanel = estado === "BORRADOR";
  const ref = estado === "NUEVO" ? "Nueva transferencia" : "DEM/INT/00012";
  const [tono, etiqueta] = PILL_DOC[estado];
  return (
    <div className="relative h-full bg-background text-foreground">
      <BarraSistema activo="Operaciones" menuAbierto={menuReportes ? "Reportes" : undefined} />
      <Migas items={["Operaciones", "Transferencias", ref]} />
      <div className="px-8 pb-8 pt-3">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground"><ArrowLeft className="h-4 w-4" /></span>
            <h1 className="truncate font-mono text-[18px] font-semibold tracking-tight">{ref}</h1>
            <StatusPill tone={tono}>{etiqueta}</StatusPill>
          </div>
          <div className="flex items-center gap-2">
            {(estado === "HECHO" || estado === "LISTO") && <Button size="sm" variant="outline"><Printer className="h-4 w-4" /> Imprimir</Button>}
            {["BORRADOR", "EN_REVISION", "LISTO"].includes(estado) && <Button size="sm" variant="ghost" className="text-destructive"><Ban className="h-4 w-4" /> Cancelar</Button>}
            {(estado === "EN_REVISION" || estado === "LISTO") && <Button size="sm" variant="outline"><Undo2 className="h-4 w-4" /> Regresar a borrador</Button>}
            {editable && <Button size="sm" variant="outline" {...tut("guardar")}><Save className="h-4 w-4" /> Guardar</Button>}
            {estado === "BORRADOR" && <Button size="sm" disabled={!linea} {...tut("revision")}><Send className="h-4 w-4" /> Enviar a revisión</Button>}
            {estado === "EN_REVISION" && <Button size="sm" {...tut("aprobar")}><Check className="h-4 w-4" /> Aprobar</Button>}
            {estado === "LISTO" && <Button size="sm" {...tut("validar")}><CheckCheck className="h-4 w-4" /> Validar</Button>}
          </div>
        </div>

        {estado === "EN_REVISION" && <Aviso tono="warn">En revisión: solo lectura. Revísalo y pulsa Aprobar, o regrésalo a borrador para corregirlo.</Aviso>}
        {estado === "LISTO" && <Aviso tono="info">Aprobado. Al pulsar Validar se moverá el stock.</Aviso>}
        {estado === "HECHO" && <Aviso tono="ok">Validado el 26/11/2026 · registrado por Logística Demo. El stock ya se actualizó.</Aviso>}

        <section className="mb-3 rounded-lg border border-border bg-card p-4">
          <div className="grid grid-cols-4 gap-x-4 gap-y-3">
            <Campo label="Tipo de operación" req tipo="select" valor="Consignación entregada" deshabilitado={!editable} />
            <Campo label="Proyecto" req tipo="combo" valor="Proyecto Fibra Lima Demo" deshabilitado={!editable} />
            <Campo label="Guía de remisión / Doc." valor="T001-000245" mono deshabilitado={!editable && estado !== "LISTO"} />
            <Campo label="Fecha de traslado" valor="26/11/2026" deshabilitado={!editable} />
            <Campo label="Almacén origen" req tipo="combo" valor="Almacen Norte" deshabilitado={!editable} />
            <Campo label="Ubicación origen" req tipo="select" valor="NORTE/STOCK" mono deshabilitado={!editable} />
            <div className="relative">
              <Campo label="Almacén destino" req tipo="combo" valor={destino ? "Yola Ponce" : ""} placeholder="Seleccionar…" deshabilitado={!editable} clave="destino" resaltar={comboDestino || resaltar === "destino"} />
              {comboDestino && <ComboAbierto opciones={CUADRILLAS_NORTE} className="left-0 top-full mt-1 w-full" />}
            </div>
            <Campo label="Ubicación destino" req tipo="select" valor={destino ? "YPONCE/STOCK" : ""} placeholder="Seleccionar…" mono deshabilitado={!editable} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
            {["Instrucciones de operaciones", "Observaciones de almacén"].map((l) => (
              <div key={l} className="space-y-1">
                <span className="block text-[11.5px] font-medium text-muted-foreground">{l}</span>
                <div className={cn("h-[52px] rounded-md border border-input bg-input/30 px-3 py-2 text-[13px] text-muted-foreground shadow-xs", !editable && "opacity-50")}>{l.startsWith("Instr") ? "Instrucciones…" : "Observaciones…"}</div>
              </div>
            ))}
          </div>
        </section>

        <div className={cn("grid gap-3", conPanel && "grid-cols-[300px_1fr]")}>
          {conPanel && (
            <aside className="flex flex-col rounded-lg border border-border bg-card" style={{ animation: "auth-entrada .3s ease-out both" }}>
              <div className="space-y-2 border-b border-border p-2.5">
                <p className="text-[12px] font-semibold">Añadir productos</p>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <div className="flex h-8 items-center rounded-md border border-input bg-input/30 pl-8 text-[13px] text-muted-foreground shadow-xs">Buscar SKU o nombre…</div>
                </div>
                <p className="text-[11.5px] text-muted-foreground">Solo lo que hay en <span className="font-mono font-semibold text-foreground">NORTE/STOCK</span></p>
              </div>
              <ul className="p-1">
                {STOCK_NORTE.map((p) => (
                  <li key={p.sku} {...tut(`prod-${p.sku}`)} className={cn("flex w-full items-start justify-between gap-2 rounded-md border-l-2 px-2 py-1.5", p.serie ? "border-l-chart-4" : "border-l-ok", linea && p.sku === "DM-RJ45" && "bg-accent")}>
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-medium">{p.nombre}</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><span className="font-mono">{p.sku}</span>{p.serie && <span className="text-chart-4">Por serie</span>}</span>
                    </span>
                    <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-muted-foreground">{p.stock}</span>
                  </li>
                ))}
              </ul>
            </aside>
          )}
          <section className="min-w-0 rounded-lg border border-border bg-card">
            <header className="flex items-center justify-between border-b border-border px-3 py-2.5">
              <p className="text-[12.5px] font-semibold">Productos a mover ({linea ? 1 : 0})</p>
              <span className="text-[12px] tabular-nums text-muted-foreground">{linea ? cantidad : 0} unidades</span>
            </header>
            {!linea ? (
              <p className="px-3 py-12 text-center text-[12.5px] text-muted-foreground">
                {estado === "NUEVO"
                  ? <>Completa la cabecera y pulsa <strong className="text-foreground">Guardar</strong>: el documento queda en borrador y entonces podrás añadir los materiales del almacén de origen.</>
                  : "Busca y agrega productos desde el panel izquierdo."}
              </p>
            ) : (
              <table className="w-full text-[12.5px]">
                <thead className="bg-surface">
                  <tr className="border-b border-border text-left text-[11.5px] font-semibold text-muted-foreground">
                    <th className="h-9 px-3">SKU</th><th className="px-3">Producto</th><th className="px-3">UdM</th><th className="px-3">Rastreo</th>
                    <th className="px-3">Origen</th><th className="px-3">Destino</th>
                    {editable && <th className="px-3 text-right">Disp.</th>}
                    <th className="px-3 text-right">Cant.</th><th className="px-3 text-right">Trazab.</th>
                    {editable && <th className="w-8" />}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border/70 last:border-0" style={{ animation: "auth-entrada .3s ease-out both" }}>
                    <td className="px-3 py-1.5 font-mono text-[11.5px] text-muted-foreground">DM-RJ45</td>
                    <td className="px-3 py-1.5 font-medium">Conector RJ45</td>
                    <td className="px-3 py-1.5 text-muted-foreground">UNIDADES</td>
                    <td className="px-3 py-1.5"><StatusPill tone="neutral">Sin rastreo</StatusPill></td>
                    {["NORTE/STOCK", "YPONCE/STOCK"].map((u) => (
                      <td key={u} className="px-3 py-1.5">
                        {editable
                          ? <span className="flex h-7 min-w-[130px] items-center rounded-md border border-input bg-background px-2.5 font-mono text-[11.5px]">{u}</span>
                          : <span className="font-mono text-[11.5px] font-semibold">{u}</span>}
                      </td>
                    ))}
                    {editable && <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">410</td>}
                    <td className="px-3 py-1.5 text-right">
                      {editable
                        ? <span {...tut("cantidad")} className={cn("ml-auto flex h-7 w-20 items-center justify-end rounded-md border border-input bg-input/30 px-3 tabular-nums shadow-xs transition-shadow duration-300", resaltar === "cantidad" && "border-ring ring-2 ring-ring/30")}>{cantidad}</span>
                        : <span className="font-semibold tabular-nums">{cantidad}</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right"><span className="text-muted-foreground">—</span></td>
                    {editable && <td className="px-1 py-1.5"><span className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground"><Trash2 className="h-3.5 w-3.5" /></span></td>}
                  </tr>
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
      {confirmar && <Confirmacion titulo="Confirmar validación" texto="¿Seguro que deseas validar «DEM/INT/00012»? Esto ejecutará los movimientos de stock y ya no se podrá editar." />}
    </div>
  );
}

// ═════════════════════ Centros de Distribución ═════════════════════

const ZONAS = ["Almacen Este", "Almacen Norte", "Almacen Oeste", "Almacen Sur"];
const CUADRILLAS: [string, string][] = [
  ["Ana Flores", "Almacen Este"], ["Diego Castro", "Almacen Oeste"], ["Elena Rios", "Almacen Oeste"], ["Jorge Paredes", "Almacen Sur"],
  ["Lucia Torres", "Almacen Sur"], ["Marco Salas", "Almacen Norte"], ["Pedro Huaman", "Almacen Este"], ["Rosa Medina", "Almacen Norte"], ["Yola Ponce", "Almacen Norte"],
];

function Tarjeta({ nombre, zona, principal, clave, activa }: { nombre: string; zona?: string; principal: boolean; clave?: string; activa?: boolean }) {
  return (
    <div
      {...(clave ? tut(clave) : {})}
      className={cn(
        "relative flex h-[104px] flex-col justify-between overflow-hidden rounded-lg border p-3.5 transition-all duration-300",
        principal ? "border-primary/25 bg-gradient-to-br from-primary/25 via-primary/12 to-primary/5" : "border-orange-500/15 bg-gradient-to-br from-orange-700/25 via-red-900/15 to-red-950/5",
        activa && "-translate-y-px border-orange-500/40 shadow-md",
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", principal ? "bg-primary/15 text-primary" : "bg-orange-500/10 text-orange-500")}>
          {principal ? <Warehouse className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-semibold uppercase leading-tight text-foreground">{nombre}</p>
          <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{principal ? "Almacén principal" : "Contratista"}{zona ? ` · ${zona}` : ""}</p>
        </div>
      </div>
      <div>
        <p className="text-[10px] text-muted-foreground">Ítems</p>
        <p className="text-[15px] font-bold leading-tight tabular-nums text-foreground">6</p>
      </div>
    </div>
  );
}

function SeccionCentros({ icono: Icono, titulo, cantidad, children }: { icono: typeof Warehouse; titulo: string; cantidad?: number; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Icono className="h-3.5 w-3.5" /> {titulo}{cantidad !== undefined && <span className="font-normal normal-case tracking-normal"> · {cantidad}</span>}
      </p>
      <div className="grid grid-cols-4 gap-3">{children}</div>
    </section>
  );
}

export function PantallaCentros({ activa }: { activa?: string }) {
  return (
    <div className="h-full bg-background text-foreground">
      <BarraSistema activo="Reportes" />
      <Migas items={["Reportes", "Stock"]} />
      <div className="px-8 pb-8 pt-3">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight"><BarChart3 className="h-[18px] w-[18px] text-muted-foreground" /> Centros de Distribución</h1>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline"><Layers className="h-4 w-4" /> Stock General</Button>
            <div className="flex rounded-md border border-border p-0.5">
              <span className="flex h-7 w-7 items-center justify-center rounded bg-accent text-foreground"><LayoutGrid className="h-4 w-4" /></span>
              <span className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground"><List className="h-4 w-4" /></span>
            </div>
          </div>
        </div>
        <div className="mb-4 flex items-center gap-3">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <div className="flex h-8 items-center rounded-md border border-input bg-background pl-8 text-[13px] text-muted-foreground">Buscar almacén...</div>
          </div>
          <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><List className="h-3.5 w-3.5" /> Agrupar: <span className="px-1 font-semibold text-foreground">Ninguno</span></span>
        </div>
        <SeccionCentros icono={Warehouse} titulo="Almacenes principales">{ZONAS.map((z) => <Tarjeta key={z} nombre={z} principal />)}</SeccionCentros>
        <SeccionCentros icono={Wrench} titulo="Contratas / cuadrillas" cantidad={CUADRILLAS.length}>
          {CUADRILLAS.map(([n, z]) => <Tarjeta key={n} nombre={n} zona={z} principal={false} clave={n === "Yola Ponce" ? "card-yola" : undefined} activa={activa === n} />)}
        </SeccionCentros>
      </div>
    </div>
  );
}

// ═════════════════════ Stock de una cuadrilla ═════════════════════

interface FilaStock { ubic: string; sku: string; nombre: string; udm: string; cat: string; fisico: number; serie?: string; reservado?: number; transito?: number }
const STOCK_YOLA: (FilaStock & { series?: string[] })[] = [
  { ubic: "STOCK", sku: "DM-CAB-01", nombre: "Cable drop 1 hilo", udm: "METROS", cat: "CABLEADO", fisico: 300 },
  { ubic: "STOCK", sku: "DM-CON-01", nombre: "Conector SC/APC", udm: "UNIDADES", cat: "ACCESORIOS", fisico: 30 },
  { ubic: "STOCK", sku: "DM-DEC-01", nombre: "Decodificador demo HD", udm: "UNIDADES", cat: "EQUIPOS", fisico: 2, series: ["DECN0003", "DECN0004"] },
  { ubic: "STOCK", sku: "DM-ONT-01", nombre: "ONT demo GPON", udm: "UNIDADES", cat: "EQUIPOS", fisico: 4, series: ["ONTN0005", "ONTN0006", "ONTN0007", "ONTN0008"] },
  { ubic: "STOCK", sku: "DM-RJ45", nombre: "Conector RJ45", udm: "UNIDADES", cat: "ACCESORIOS", fisico: 40 },
  { ubic: "STOCK", sku: "DM-ROS-01", nombre: "Roseta optica", udm: "UNIDADES", cat: "ACCESORIOS", fisico: 10 },
];
const num = (n: number) => n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PantallaStock({ porSerie, resaltar }: { porSerie?: boolean; resaltar?: string }) {
  const filas: FilaStock[] = porSerie
    ? STOCK_YOLA.flatMap((f) => (f.series ? f.series.map((s) => ({ ...f, serie: s, fisico: 1 })) : [f]))
    : STOCK_YOLA;
  const columnas: Columna<FilaStock>[] = [
    { id: "ubic", header: "Ubicación", cell: (f) => <span className="uppercase">{f.ubic}</span> },
    { id: "sku", header: "SKU", cell: (f) => <span className="font-semibold">{f.sku}</span> },
    { id: "prod", header: "Producto", cell: (f) => <span className="uppercase">{f.nombre}</span> },
    { id: "udm", header: "Unidad", cell: (f) => <span className="uppercase">{f.udm}</span> },
    { id: "cat", header: "Categoría", cell: (f) => <span className="uppercase">{f.cat}</span> },
    ...(porSerie ? [{ id: "serie", header: "Serie/Lote", cell: (f: FilaStock) => <span className={cn("font-mono text-[12px]", f.serie && "text-foreground")}>{f.serie ?? "—"}</span> }] : []),
    { id: "fis", header: "Físico", right: true, cell: (f) => <span className="font-semibold tabular-nums">{num(f.fisico)}</span> },
    { id: "res", header: "Reservado", right: true, cell: () => <span className="tabular-nums text-muted-foreground">{num(0)}</span> },
    { id: "tra", header: "En Tránsito", right: true, cell: () => <span className="tabular-nums text-muted-foreground">{num(0)}</span> },
    { id: "disp", header: "Disponible", right: true, cell: (f) => <span className="font-semibold tabular-nums text-ok">{num(f.fisico)}</span> },
  ];
  const pill = (activo: boolean, texto: string, clave: string) => (
    <span {...tut(clave)} className={cn("flex h-7 items-center rounded-md px-2.5 text-[11.5px] font-semibold transition-colors duration-300", activo ? "bg-primary text-primary-foreground" : "border border-border text-foreground")}>{texto}</span>
  );
  return (
    <div className="h-full bg-background text-foreground">
      <BarraSistema activo="Reportes" />
      <Migas items={["Reportes", "Stock"]} />
      <div className="px-8 pb-8 pt-3">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <span className="mt-3 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground"><ArrowLeft className="h-4 w-4" /></span>
            <div className="min-w-0">
              <p className={ROTULO}>Stock</p>
              <h1 className="truncate text-[18px] font-bold uppercase tracking-tight">Proyecto Fibra Lima Demo - Yola Ponce</h1>
              <p className="text-[12px] text-muted-foreground">{porSerie ? "Vista detallada" : "Vista resumen"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm"><PackagePlus className="h-4 w-4" /> Pedir reabastecimiento</Button>
            <Button size="sm" variant="ghost"><Download className="h-4 w-4" /></Button>
          </div>
        </div>
        <Tabla
          columnas={columnas}
          filas={filas}
          clave={(f) => f.sku + (f.serie ?? "")}
          filaClave={(f) => (f.sku === "DM-RJ45" ? "fila-rj45" : f.serie === "ONTN0005" ? "fila-serie" : undefined)}
          resaltar={(f) => resaltar === f.sku}
          toolbar={
            <>
              <span className="flex h-8 w-48 items-center justify-between rounded-md border border-input bg-background px-2.5 text-[13px]">Todas las ubicaciones</span>
              <div className="relative w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <div className="flex h-8 items-center rounded-md border border-input bg-background pl-8 text-[13px] text-muted-foreground">Buscar por nombre o SKU...</div>
              </div>
              <div className="ml-auto flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                Desglosar: {pill(!!porSerie, "Por Serie", "por-serie")} {pill(false, "Por Obra", "por-obra")}
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground"><Columns3 className="h-4 w-4" /></span>
            </>
          }
        />
      </div>
    </div>
  );
}

// ═════════════════════ Mis SOT (celular del técnico) ═════════════════════

export function PantallaMisSOT({ tocada }: { tocada?: boolean }) {
  const tarjeta = (numero: string, cliente: string, dir: string, clave?: string) => (
    <div {...(clave ? tut(clave) : {})} className={cn("flex items-center gap-3 rounded-lg border border-border bg-card p-3.5 transition-colors", tocada && clave && "bg-accent")}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="font-mono text-[15px] font-semibold">{numero}</span><StatusPill tone="neutral">Por llenar</StatusPill></div>
        <p className="mt-0.5 truncate text-[13px]">{cliente}</p>
        <p className="flex items-center gap-1 truncate text-[12px] text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{dir}</p>
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">Sin servicio</p>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </div>
  );
  return (
    <div className="h-full bg-background text-foreground">
      <BarraMovil />
      <div className="px-4 pb-10 pt-3">
        <div className="mb-4 rounded-lg border border-border bg-card p-3.5">
          <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground"><UserRound className="h-3.5 w-3.5" /> Hola</p>
          <p className="text-[16px] font-semibold">Yola Ponce</p>
          <div className="mt-2.5 flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-[13px] font-medium">
            <span className="flex items-center gap-2"><Package className="h-4 w-4 text-muted-foreground" /> Mi stock</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </div>
        </div>
        <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"><ClipboardList className="h-3.5 w-3.5" /> Por llenar · 2</h2>
        <div className="mb-5 space-y-2">
          {tarjeta("70010003", "Cliente Demo C", "Calle Ejemplo 789", "sot-70010003")}
          {tarjeta("70010004", "Cliente Demo D", "Av. Los Pinos 321")}
        </div>
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Liquidadas · 4 ▸</p>
      </div>
    </div>
  );
}

// ═════════════════════ Liquidación de una SOT ═════════════════════

export type EstadoOT = "PENDIENTE" | "LISTA" | "LIQUIDADA";
const PILL_OT: Record<EstadoOT, ["neutral" | "warn" | "ok", string]> = { PENDIENTE: ["neutral", "Por llenar"], LISTA: ["warn", "En aprobación"], LIQUIDADA: ["ok", "Liquidada"] };
const OPCIONES_INSTALADO = [
  { valor: "cable", label: "Cable drop 1 hilo", sub: "300" },
  { valor: "rj45", label: "Conector RJ45", sub: "40" },
  { valor: "ont", label: "ONT demo GPON", sub: "4" },
  { valor: "roseta", label: "Roseta optica", sub: "10" },
];

export interface EstadoSOT {
  estado: EstadoOT;
  servicio?: boolean;
  acta?: boolean;
  comboInst?: string;          // opción resaltada mientras el combo está abierto
  inst?: number;               // líneas instaladas (0–3)
  cable?: number;
  dlgSeries?: boolean;
  serieMarcada?: boolean;
  serieOk?: boolean;
  retiro?: boolean;
  serieRetiro?: string;        // lo tecleado en el campo de serie
  chipRetiro?: boolean;
  confirmar?: boolean;
  obs?: boolean;
  ancla?: string;
  resaltar?: string;
}

/** La SOT tal como la ve el técnico en el celular (movil) o logística en el escritorio. */
export function PantallaSOT({ s, movil }: { s: EstadoSOT; movil?: boolean }) {
  const { estado } = s;
  const enAprobacion = estado === "LISTA";
  const editable = movil ? estado === "PENDIENTE" : estado === "LISTA";
  const [tono, etiqueta] = PILL_OT[estado];
  const inst = s.inst ?? 0;
  const cable = s.cable ?? 45;
  const lineas = [
    { k: "cable", nombre: "Cable drop 1 hilo", sku: "DM-CAB-01", tienes: 300, cant: cable, udm: "METROS" },
    { k: "rj45", nombre: "Conector RJ45", sku: "DM-RJ45", tienes: 40, cant: 2, udm: "" },
    { k: "ont", nombre: "ONT demo GPON", sku: "DM-ONT-01", tienes: 4, cant: s.serieOk ? 1 : 0, serie: true, udm: "" },
  ].slice(0, inst);
  const rejilla = movil ? "grid grid-cols-1 gap-x-4 gap-y-3" : "grid grid-cols-4 gap-x-4 gap-y-3";
  const dos = movil ? "" : "col-span-2";
  const res = (k: string) => s.resaltar === k;

  const contenido = (
    <div className={movil ? "px-4 pb-24 pt-3" : "px-8 pb-10 pt-3"}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground"><ArrowLeft className="h-4 w-4" /></span>
          <div className="min-w-0">
            <p className={ROTULO}>SOT</p>
            <h1 className="truncate font-mono text-[19px] font-semibold leading-tight tracking-tight">70010003</h1>
          </div>
          <StatusPill tone={tono}>{etiqueta}</StatusPill>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {estado === "LIQUIDADA" && <Button size="sm" variant="outline"><Printer className="h-4 w-4" /> Imprimir</Button>}
          {estado === "LIQUIDADA" && !movil && <Button size="sm" variant="outline"><RotateCcw className="h-4 w-4" /> Reabrir</Button>}
          {editable && !movil && <Button size="sm" variant="ghost" className="text-destructive"><Ban className="h-4 w-4" /> Cancelar</Button>}
          {editable && !movil && <Button size="sm" variant="outline"><Undo2 className="h-4 w-4" /> Devolver al técnico</Button>}
          {editable && <Button size="sm" variant="outline"><Save className="h-4 w-4" /> Guardar</Button>}
          {editable && movil && <Button size="sm" disabled={!(s.serieOk && s.chipRetiro)} {...tut("m-enviar")}><Send className="h-4 w-4" /> Enviar a aprobación</Button>}
          {editable && !movil && <Button size="sm" {...tut("d-validar")}><CheckCheck className="h-4 w-4" /> Validar liquidación</Button>}
        </div>
      </div>

      {estado === "PENDIENTE" && <Aviso tono="neutral">Rellena los datos del acta, lo que instalaste y lo que retiraste, y pulsa <strong>Enviar a aprobación</strong>. Logística la revisará contra el acta.</Aviso>}
      {enAprobacion && movil && <Aviso tono="warn">Enviada el 26/11/2026. Logística la está revisando contra el acta; ya no puedes editarla.</Aviso>}
      {enAprobacion && !movil && <Aviso tono="warn">En aprobación desde el 26/11/2026: el material está reservado. Logística revisa contra el acta, corrige lo que haga falta y pulsa <strong>Validar liquidación</strong>.</Aviso>}
      {estado === "LIQUIDADA" && (
        <Aviso tono="ok">
          Validada el 26/11/2026. Lo instalado salió con <span className="font-mono font-semibold text-primary">DEM/OUT/00004</span>. Lo retirado entró al almacén del técnico con <span className="font-mono font-semibold text-primary">DEM/IN/00009</span>. Para corregirla, reábrela: los movimientos se revierten.
        </Aviso>
      )}

      <section className="mb-3 rounded-lg border border-border bg-card p-4">
        <div className={rejilla}>
          <Campo label="Técnico / cuadrilla" tipo="combo" valor="Yola Ponce" deshabilitado />
          <Campo label="Ubicación de lo instalado" tipo="select" valor="YPONCE/STOCK" mono deshabilitado={!editable} />
          <Campo label="Fecha de atención" req valor={s.acta || !movil ? "26/11/2026" : ""} placeholder="dd/mm/aaaa" deshabilitado={!editable} />
          <Campo label="Proyecto" valor="Proyecto Fibra Lima Demo" deshabilitado />
          <div className={cn("space-y-1", dos)}>
            <span className="block text-[11.5px] font-medium text-muted-foreground">Tipo de servicio</span>
            <div className={cn("flex flex-col gap-1.5", !movil && "flex-row")}>
              {["Instalacion", "FTTH", "Alta nueva"].map((n, i) => (
                (s.servicio || i === 0) && (
                  <div key={n} {...(i === 0 ? tut("servicio") : {})} className={cn("flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-2.5 text-[13px] transition-shadow duration-300", !editable && "opacity-50", res("servicio") && "border-ring ring-2 ring-ring/30")} style={i ? { animation: "auth-entrada .25s ease-out both" } : undefined}>
                    <span className={cn(!s.servicio && "text-muted-foreground")}>{s.servicio ? n : "Seleccionar servicio…"}</span>
                  </div>
                )
              ))}
            </div>
            {editable && s.servicio && <span className="block text-[11.5px] text-muted-foreground">Instalacion › FTTH › Alta nueva</span>}
          </div>
          <Campo label="Cliente / abonado" valor="Cliente Demo C" deshabilitado={!editable} />
          <Campo label="DNI / RUC del cliente" valor="" mono deshabilitado={!editable} />
          <Campo label="Dirección" valor="Calle Ejemplo 789" deshabilitado={!editable} className={dos} />
          <Campo label="Nº de acta" valor={s.acta || !movil ? "ACT-0003" : ""} mono deshabilitado={!editable} clave="acta" resaltar={res("acta")} />
          <Campo label="Confirmación del servicio" valor="" placeholder="Código de confirmación" mono deshabilitado={!editable} />
        </div>
        <div className={cn("mt-3 grid gap-3 border-t border-border pt-3", !movil && "grid-cols-2")}>
          <div className="space-y-1">
            <span className="block text-[11.5px] font-medium text-muted-foreground">Comentarios del técnico</span>
            <div className={cn("h-[52px] rounded-md border border-input bg-input/30 px-3 py-2 text-[13px] shadow-xs", !editable && "opacity-50")}>{s.acta || !movil ? "Instalación conforme, cliente firmó el acta." : ""}</div>
          </div>
          {!movil && (
            <div className="space-y-1">
              <span className="block text-[11.5px] font-medium text-muted-foreground">Observación de logística (revisión contra el acta)</span>
              <div {...tut("obs")} className={cn("h-[52px] rounded-md border border-input bg-input/30 px-3 py-2 text-[13px] shadow-xs transition-shadow duration-300", !editable && "opacity-50", res("obs") && "border-ring ring-2 ring-ring/30")}>
                {s.obs ? "Según acta eran 40 m de cable." : <span className="text-muted-foreground">Ej.: según acta eran 15 m de cable</span>}
              </div>
            </div>
          )}
        </div>
      </section>

      <section {...tut("sec-inst")} className="mb-3 rounded-lg border border-border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <div>
            <p className="text-[12.5px] font-semibold">Materiales y equipos instalados ({lineas.length})</p>
            <p className="text-[11.5px] text-muted-foreground">Salen de YPONCE/STOCK al validar · {lineas.reduce((a, l) => a + l.cant, 0)} unidades</p>
          </div>
          {editable && movil && (
            <div className="relative w-full">
              <div {...tut("m-anadir")} className={cn("flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-2.5 text-[13px] text-muted-foreground", s.comboInst && "border-ring ring-2 ring-ring/30")}>+ Añadir lo instalado…</div>
              {s.comboInst && <ComboAbierto opciones={OPCIONES_INSTALADO.filter((o) => !lineas.some((l) => l.k === o.valor))} elegida={s.comboInst} className="left-0 top-full mt-1 w-full" />}
            </div>
          )}
        </header>
        {lineas.length === 0 ? (
          <p className="px-3 py-8 text-center text-[12.5px] text-muted-foreground">Añade los materiales y equipos que instalaste.</p>
        ) : (
          <ul className="divide-y divide-border/70">
            {lineas.map((l) => (
              <li key={l.k} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2" style={{ animation: "auth-entrada .3s ease-out both" }}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{l.nombre}</p>
                  <p className="text-[11px] text-muted-foreground"><span className="font-mono">{l.sku}</span>{editable && <> · tienes {l.tienes}</>}</p>
                </div>
                {l.serie ? (
                  <span {...tut("m-series")}><StatusPill tone={l.cant ? "ok" : "warn"}>{l.cant ? "✓ " : ""}{l.cant} serie(s)</StatusPill></span>
                ) : editable ? (
                  <span {...tut(`cant-${l.k}`)} className={cn("flex h-8 w-20 items-center justify-end rounded-md border border-input bg-input/30 px-3 text-[13px] tabular-nums shadow-xs transition-shadow duration-300", res(`cant-${l.k}`) && "border-ring ring-2 ring-ring/30")}>{l.cant}</span>
                ) : <span className="text-[13px] font-semibold tabular-nums">{l.cant} {l.udm}</span>}
                {editable && <span className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground"><Trash2 className="h-4 w-4" /></span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section {...tut("sec-ret")} className="rounded-lg border border-border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <div>
            <p className="text-[12.5px] font-semibold">Equipos retirados al cliente ({s.retiro ? 1 : 0})</p>
            <p className="text-[11.5px] text-muted-foreground">Entran a tu almacén (ubicación RETIRO) al validar. Escanea o escribe la serie.</p>
          </div>
          {editable && movil && <div {...tut("m-retiro")} className="flex h-9 w-full items-center rounded-md border border-input bg-background px-2.5 text-[13px] text-muted-foreground">+ Añadir equipo retirado…</div>}
        </header>
        {!s.retiro ? (
          <p className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">Si retiraste algún equipo o material del cliente, añádelo aquí.</p>
        ) : (
          <ul className="divide-y divide-border/70">
            <li className="space-y-1.5 px-3 py-2" style={{ animation: "auth-entrada .3s ease-out both" }}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">ONT demo GPON</p>
                  <p className="font-mono text-[11px] text-muted-foreground">DM-ONT-01</p>
                </div>
                <StatusPill tone={s.chipRetiro ? "ok" : "warn"}>{s.chipRetiro ? 1 : 0} serie(s)</StatusPill>
                {editable && <span className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground"><Trash2 className="h-4 w-4" /></span>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {s.chipRetiro && <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11.5px]" style={{ animation: "auth-entrada .25s ease-out both" }}>ONTVIEJA0003{editable && <X className="h-3 w-3 text-muted-foreground" />}</span>}
                {editable && (
                  <div className="relative min-w-[200px] flex-1">
                    <ScanLine className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <div {...tut("m-serie")} className={cn("flex h-8 items-center rounded-md border border-input bg-input/30 pl-8 pr-9 font-mono text-[12px] shadow-xs", s.serieRetiro !== undefined && !s.chipRetiro && "border-ring ring-2 ring-ring/30")}>
                      {s.serieRetiro ? <span>{s.serieRetiro}<span className="ml-px inline-block h-3.5 w-px animate-pulse bg-foreground align-middle" /></span> : <span className="text-muted-foreground">Serie del equipo retirado</span>}
                    </div>
                    <span {...tut("m-serie-mas")} className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground"><Plus className="h-3.5 w-3.5" /></span>
                  </div>
                )}
              </div>
            </li>
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <div className="relative flex h-full flex-col bg-background text-foreground">
      {movil ? <BarraMovil /> : <BarraSistema activo="Operaciones" />}
      {!movil && <Migas items={["Operaciones", "Liquidaciones", "70010003"]} />}
      <Desplazable ancla={s.ancla} className="min-h-0 flex-1">{contenido}</Desplazable>
      {s.dlgSeries && <DialogoSeries movil={movil} marcada={s.serieMarcada} />}
      {s.confirmar && (movil
        ? <Confirmacion movil titulo="Enviar a aprobación" texto="La SOT 70010003 pasará a logística para su revisión. Tu material quedará reservado y ya no podrás editarla." confirmar="m-confirmar" />
        : <Confirmacion titulo="Validar liquidación" texto="Se descontará lo instalado de YPONCE/STOCK y entrará lo retirado a RETIRO. Confirma que lo revisaste contra el acta." confirmar="d-confirmar" />)}
    </div>
  );
}

/** Diálogo para elegir las series que el técnico tiene en su stock. */
function DialogoSeries({ movil, marcada }: { movil?: boolean; marcada?: boolean }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/50" style={{ animation: "auth-entrada .2s ease-out both" }}>
      <div className={cn("grid gap-3 rounded-lg border border-border bg-background p-5 shadow-lg", movil ? "mx-4 w-full" : "w-[420px]")}>
        <p className="text-[15px] font-semibold">Series · ONT demo GPON</p>
        <p className="text-[12px] text-muted-foreground">Elige las series que instalaste (en YPONCE/STOCK).</p>
        <ul className="divide-y divide-border/70 rounded-md border border-border">
          {["ONTN0005", "ONTN0006", "ONTN0007", "ONTN0008"].map((s, i) => (
            <li key={s} {...(i === 0 ? tut("serie-0005") : {})} className="flex items-center gap-2.5 px-3 py-2 font-mono text-[12.5px]">
              <span className={cn("flex h-4 w-4 items-center justify-center rounded-[4px] border transition-colors duration-200", i === 0 && marcada ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{i === 0 && marcada && <Check className="h-3 w-3" />}</span>
              {s}
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm">Cancelar</Button>
          <Button size="sm" {...tut("series-aceptar")}>Aceptar</Button>
        </div>
      </div>
    </div>
  );
}

// ═════════════════════ Réplicas estáticas para las secciones de la portada ═════════════════════

export function ReplicaCentros() {
  return <div inert className="h-full select-none"><PantallaCentros /></div>;
}

export function ReplicaTransferencia() {
  return <div inert className="h-full select-none"><PantallaTransferencia estado="EN_REVISION" destino linea cantidad={10} /></div>;
}

/** Celular del técnico con una SOT en aprobación, escalado para la portada. */
export function ReplicaCelular({ className }: { className?: string }) {
  return (
    <div inert className={cn("h-[608px] w-[290px] select-none", className)}>
      <div className="origin-top-left" style={{ transform: "scale(0.7)" }}>
        <Telefono>
          <PantallaSOT movil s={{ estado: "LISTA", servicio: true, acta: true, inst: 3, serieOk: true, retiro: true, chipRetiro: true, ancla: "sec-inst" }} />
        </Telefono>
      </div>
    </div>
  );
}
