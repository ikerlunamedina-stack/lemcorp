"use client";
// Centros de Distribución: tarjetas de los almacenes principales (zonas) y de las contratas / cuadrillas,
// con sus ítems en stock. Cada tarjeta abre el stock de ese almacén.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, LayoutGrid, Layers, List, Search, Warehouse, Wrench } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { DataTable, PageBody, StatusPill, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { normalizarNombre } from "@/lib/normalizar";
import type { AlmacenResumen } from "@/lib/stock-tipos";
import { cn } from "@/lib/utils";

type Agrupar = "NINGUNO" | "PROYECTO" | "ZONA";
const VISTA_KEY = "lemcorp.stock.vista";

function Tarjeta({ a }: { a: AlmacenResumen }) {
  const principal = !a.esContrata;
  return (
    <Link
      href={`/stock/${a.id}`}
      className={cn(
        "group relative flex h-[104px] flex-col justify-between overflow-hidden rounded-lg border p-3.5 transition-all hover:-translate-y-px hover:shadow-md",
        principal
          ? "border-primary/25 bg-gradient-to-br from-primary/25 via-primary/12 to-primary/5 hover:border-primary/45"
          : "border-orange-500/15 bg-gradient-to-br from-orange-700/25 via-red-900/15 to-red-950/5 hover:border-orange-500/35",
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", principal ? "bg-primary/15 text-primary" : "bg-orange-500/10 text-orange-500")}>
          {principal ? <Warehouse className="h-4 w-4" /> : <Wrench className="h-4 w-4" />}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-semibold uppercase leading-tight text-foreground" title={a.nombre}>{a.persona?.nombre ?? a.nombre}</p>
          <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {principal ? "Almacén principal" : "Contratista"}{a.padre ? ` · ${a.padre.nombre}` : ""}
          </p>
        </div>
      </div>
      <div>
        <p className="text-[10px] text-muted-foreground">Ítems</p>
        <p className="text-[15px] font-bold leading-tight tabular-nums text-foreground">{a.items}</p>
      </div>
    </Link>
  );
}

function Seccion({ icono: Icono, titulo, cantidad, children }: { icono: typeof Warehouse; titulo: string; cantidad?: number; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Icono className="h-3.5 w-3.5" /> {titulo}{cantidad !== undefined && <span className="font-normal normal-case tracking-normal"> · {cantidad}</span>}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>
    </section>
  );
}

export default function CentrosDistribucionPage() {
  const [almacenes, setAlmacenes] = useState<AlmacenResumen[] | null>(null);
  const [q, setQ] = useState("");
  const [agrupar, setAgrupar] = useState<Agrupar>("NINGUNO");
  const [vista, setVista] = useState<"grid" | "lista">("grid");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia de vista guardada (solo en el navegador)
    try { const v = localStorage.getItem(VISTA_KEY); if (v === "grid" || v === "lista") setVista(v); } catch { /* sin almacenamiento */ }
    fetch("/api/v1/stock/resumen", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error); setAlmacenes(j.almacenes); })
      .catch((e) => { toast({ title: "No se pudo cargar el stock", description: String(e?.message ?? e), variant: "destructive" }); setAlmacenes([]); });
  }, []);
  const cambiarVista = (v: "grid" | "lista") => { setVista(v); try { localStorage.setItem(VISTA_KEY, v); } catch { /* sin almacenamiento */ } };

  const filtrados = useMemo(() => {
    const n = normalizarNombre(q);
    return (almacenes ?? []).filter((a) => !n || normalizarNombre(`${a.nombre} ${a.codigo ?? ""} ${a.persona?.nombre ?? ""}`).includes(n));
  }, [almacenes, q]);
  const principales = filtrados.filter((a) => !a.esContrata);
  const contratas = filtrados.filter((a) => a.esContrata);

  const bloques = () => {
    if (agrupar === "PROYECTO") {
      const proyectos = [...new Map(filtrados.map((a) => [a.obra.id, a.obra])).values()];
      return proyectos.map((p) => {
        const de = filtrados.filter((a) => a.obra.id === p.id);
        return (
          <div key={p.id} className="mb-2">
            <h2 className="mb-3 text-[14px] font-semibold">{p.nombre}</h2>
            {de.some((a) => !a.esContrata) && <Seccion icono={Warehouse} titulo="Almacenes principales">{de.filter((a) => !a.esContrata).map((a) => <Tarjeta key={a.id} a={a} />)}</Seccion>}
            {de.some((a) => a.esContrata) && <Seccion icono={Wrench} titulo="Contratas / cuadrillas" cantidad={de.filter((a) => a.esContrata).length}>{de.filter((a) => a.esContrata).map((a) => <Tarjeta key={a.id} a={a} />)}</Seccion>}
          </div>
        );
      });
    }
    if (agrupar === "ZONA") {
      const sinZona = contratas.filter((a) => !a.padreId || !principales.some((z) => z.id === a.padreId));
      return (
        <>
          {principales.map((z) => {
            const suyas = contratas.filter((a) => a.padreId === z.id);
            return (
              <div key={z.id} className="mb-2">
                <Seccion icono={Warehouse} titulo={z.nombre}><Tarjeta a={z} /></Seccion>
                {suyas.length > 0 && <Seccion icono={Wrench} titulo={`Contratas / cuadrillas de ${z.nombre}`} cantidad={suyas.length}>{suyas.map((a) => <Tarjeta key={a.id} a={a} />)}</Seccion>}
              </div>
            );
          })}
          {sinZona.length > 0 && <Seccion icono={Wrench} titulo="Contratas / cuadrillas sin zona" cantidad={sinZona.length}>{sinZona.map((a) => <Tarjeta key={a.id} a={a} />)}</Seccion>}
        </>
      );
    }
    return (
      <>
        {principales.length > 0 && <Seccion icono={Warehouse} titulo="Almacenes principales">{principales.map((a) => <Tarjeta key={a.id} a={a} />)}</Seccion>}
        {contratas.length > 0 && <Seccion icono={Wrench} titulo="Contratas / cuadrillas" cantidad={contratas.length}>{contratas.map((a) => <Tarjeta key={a.id} a={a} />)}</Seccion>}
      </>
    );
  };

  const columnas: Columna<AlmacenResumen>[] = [
    { id: "codigo", header: "Código", sortValue: (a) => a.codigo ?? "", cell: (a) => <span className="font-mono text-[12px] font-semibold">{a.codigo ?? "—"}</span> },
    { id: "nombre", header: "Almacén", hideable: false, sortValue: (a) => a.nombre, cell: (a) => <Link href={`/stock/${a.id}`} className="font-medium uppercase hover:text-primary hover:underline">{a.nombre}</Link> },
    { id: "tipo", header: "Tipo", sortValue: (a) => (a.esContrata ? 1 : 0), cell: (a) => a.esContrata ? <StatusPill tone="warn">Contratista</StatusPill> : <StatusPill tone="primary">Almacén principal</StatusPill> },
    { id: "obra", header: "Proyecto", sortValue: (a) => a.obra.nombre, cell: (a) => <span className="text-muted-foreground">{a.obra.nombre}</span> },
    { id: "zona", header: "Zona", sortValue: (a) => a.padre?.nombre ?? "", cell: (a) => a.padre?.nombre ?? <span className="text-muted-foreground">—</span> },
    { id: "items", header: "Ítems", align: "right", sortValue: (a) => a.items, cell: (a) => <span className="font-semibold tabular-nums">{a.items}</span> },
    { id: "unidades", header: "Unidades", align: "right", sortValue: (a) => a.unidades, cell: (a) => <span className="tabular-nums">{a.unidades.toLocaleString("es-PE")}</span> },
  ];

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight"><BarChart3 className="h-[18px] w-[18px] text-muted-foreground" /> Centros de Distribución</h1>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline"><Link href="/stock/general"><Layers className="h-4 w-4" /> Stock General</Link></Button>
            <div className="flex rounded-md border border-border p-0.5">
              <button type="button" onClick={() => cambiarVista("grid")} aria-label="Vista en tarjetas" aria-pressed={vista === "grid"} className={cn("flex h-7 w-7 items-center justify-center rounded", vista === "grid" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}><LayoutGrid className="h-4 w-4" /></button>
              <button type="button" onClick={() => cambiarVista("lista")} aria-label="Vista en lista" aria-pressed={vista === "lista"} className={cn("flex h-7 w-7 items-center justify-center rounded", vista === "lista" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}><List className="h-4 w-4" /></button>
            </div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar almacén..." aria-label="Buscar almacén"
              className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30" />
          </div>
          <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <List className="h-3.5 w-3.5" /> Agrupar:
            <select value={agrupar} onChange={(e) => setAgrupar(e.target.value as Agrupar)} className="h-7 rounded-md bg-transparent px-1 text-[12px] font-semibold text-foreground outline-none hover:bg-accent">
              <option value="NINGUNO">Ninguno</option>
              <option value="PROYECTO">Proyecto</option>
              <option value="ZONA">Zona</option>
            </select>
          </label>
        </div>

        {almacenes === null ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-[104px] animate-pulse rounded-lg border border-border bg-muted/40" />)}
          </div>
        ) : filtrados.length === 0 ? (
          <p className="py-12 text-center text-[13px] text-muted-foreground">{q ? "Ningún almacén coincide con la búsqueda." : "Aún no hay almacenes."}</p>
        ) : vista === "lista" ? (
          <DataTable columns={columnas} rows={filtrados} getRowId={(a) => a.id} defaultSort={{ id: "nombre", dir: "asc" }} pageSizes={[50, 100, 200]} dense />
        ) : bloques()}
      </PageBody>
    </AppShell>
  );
}
