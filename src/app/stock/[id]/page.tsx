"use client";
// Stock de un almacén (o "general": todos). Vista resumen por ubicación y producto,
// o vista detallada desglosando por serie y/o por obra. Físico · Reservado · En tránsito · Disponible.
import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, ListChecks, MoreVertical, PackagePlus, Search } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, PageBody, StatusPill, type Columna } from "@/components/lem/corp";
import { DialogoReservas, type FilaConReserva } from "@/components/lem/dialogo-reservas";
import { DialogoReabastecimiento } from "@/components/lem/reabastecimiento-tecnico";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { descargarCsv } from "@/lib/documentos-meta";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";
import type { AlmacenResumen } from "@/lib/stock-tipos";

interface FilaApi {
  productoId: string; ubicacionId: string; ubicacion: string; sku: string; nombre: string; udm: string | null; categoria: string | null;
  requiereSerie: boolean; propiedad?: "PROPIO" | "CONSIGNADO"; cantidad: number; reservado: number; enTransito: number; disponible: number; almacenId: string; almacen: string;
}
interface SerieApi { serie: string; productoId: string; ubicacionId: string; almacenId: string; reservada: boolean }
interface Fila extends FilaApi { key: string; serie?: string }

const num = (n: number) => n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const codigoUbic = (ruta: string) => ruta.split("/").pop() ?? ruta;

export default function StockAlmacenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const general = id === "general";
  const [almacen, setAlmacen] = useState<AlmacenResumen | null>(null);
  const [almacenes, setAlmacenes] = useState<AlmacenResumen[]>([]);
  const [filas, setFilas] = useState<FilaApi[] | null>(null);
  const [series, setSeries] = useState<SerieApi[] | null>(null);
  const [porSerie, setPorSerie] = useState(false);
  const [porObra, setPorObra] = useState(false);
  const [ubic, setUbic] = useState("TODAS");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [reservasDe, setReservasDe] = useState<FilaConReserva | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      fetch("/api/v1/stock/resumen", { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/v1/stock?almacenId=${id}`, { cache: "no-store" }).then((r) => r.json()),
    ]).then(([res, st]) => {
      if (!vivo) return;
      if (!st.ok) throw new Error(st.error);
      setAlmacenes(res.almacenes ?? []);
      setAlmacen((res.almacenes ?? []).find((a: AlmacenResumen) => a.id === id) ?? null);
      setFilas(st.stock);
    }).catch((e) => { toast({ title: "No se pudo cargar el stock", description: String(e?.message ?? e), variant: "destructive" }); setFilas([]); });
    return () => { vivo = false; };
  }, [id, recarga]);

  useEffect(() => {
    if (!porSerie || series) return;
    fetch(`/api/v1/stock/series?almacenId=${id}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error); setSeries(j.series); })
      .catch((e) => { toast({ title: "No se pudieron cargar las series", description: String(e?.message ?? e), variant: "destructive" }); setSeries([]); });
  }, [porSerie, series, id]);

  const obraDe = useMemo(() => new Map(almacenes.map((a) => [a.id, a.obra.nombre])), [almacenes]);
  const esContrata = !!almacen?.esContrata;
  const { usuario } = useAuth();
  // "Pedir reabastecimiento" abre la ventana de solicitud: el técnico en su stock, o logística / el almacenero de la zona
  // en el stock de un técnico. Nace en revisión; el almacén despacha y el técnico confirma al recibir.
  const esTecnico = usuario?.rol === "TECNICO" && usuario.almacenId === id;
  const puedePedirPorTecnico = !!almacen?.padreId && (usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR" || (usuario?.rol === "ALMACENERO" && usuario.almacenId === almacen.padreId));
  const detallada = porSerie || porObra;

  // Filas visibles: resumen, o una fila por serie en los productos que se rastrean por serie
  const todas = useMemo<Fila[]>(() => {
    const base = (filas ?? []).map((f) => ({ ...f, key: `${f.almacenId}|${f.ubicacionId}|${f.productoId}` }));
    if (!porSerie || !series) return base;
    const out: Fila[] = [];
    for (const f of base) {
      const suyas = f.requiereSerie ? series.filter((s) => s.ubicacionId === f.ubicacionId && s.productoId === f.productoId && s.almacenId === f.almacenId) : [];
      if (!suyas.length) { out.push(f); continue; }
      for (const s of suyas) {
        out.push({ ...f, key: `${f.key}|${s.serie}`, serie: s.serie, cantidad: 1, reservado: s.reservada ? 1 : 0, disponible: s.reservada ? 0 : 1, enTransito: 0 });
      }
      const sinSerie = f.cantidad - suyas.length;
      if (sinSerie > 0) out.push({ ...f, key: `${f.key}|sin-serie`, serie: undefined, cantidad: sinSerie, reservado: 0, disponible: sinSerie });
    }
    return out;
  }, [filas, series, porSerie]);

  const ubicaciones = useMemo(() => [...new Set((filas ?? []).map((f) => codigoUbic(f.ubicacion)))].sort(), [filas]);
  const visibles = useMemo(() => {
    const n = normalizarNombre(q);
    return todas.filter((f) => (ubic === "TODAS" || codigoUbic(f.ubicacion) === ubic)
      && (!n || normalizarNombre(`${f.sku} ${f.nombre} ${f.serie ?? ""}`).includes(n)));
  }, [todas, ubic, q]);

  const verReservas = (f: Fila) => setReservasDe({
    ubicacionId: f.ubicacionId, productoId: f.productoId, ubicacion: f.ubicacion, sku: f.sku, nombre: f.nombre,
    cantidad: (filas ?? []).find((x) => x.ubicacionId === f.ubicacionId && x.productoId === f.productoId)?.cantidad ?? f.cantidad,
    reservado: (filas ?? []).find((x) => x.ubicacionId === f.ubicacionId && x.productoId === f.productoId)?.reservado ?? f.reservado,
    disponible: (filas ?? []).find((x) => x.ubicacionId === f.ubicacionId && x.productoId === f.productoId)?.disponible ?? f.disponible,
  });

  const columnas: Columna<Fila>[] = [
    ...(general ? [{ id: "almacen", header: "Almacén", sortValue: (f: Fila) => f.almacen, cell: (f: Fila) => <span className="block max-w-[220px] truncate uppercase">{f.almacen}</span> }] : []),
    { id: "ubic", header: "Ubicación", sortValue: (f) => f.ubicacion, cell: (f) => <span className="uppercase">{codigoUbic(f.ubicacion)}</span> },
    { id: "sku", header: "SKU", sortValue: (f) => f.sku, cell: (f) => <span className="font-semibold">{f.sku}</span> },
    { id: "producto", header: "Producto", hideable: false, sortValue: (f) => f.nombre, cell: (f) => <span className="block max-w-[320px] truncate uppercase">{f.nombre}</span> },
    { id: "unidad", header: "Unidad", sortValue: (f) => f.udm ?? "UNIDADES", cell: (f) => <span className="uppercase">{f.udm ?? "UNIDADES"}</span> },
    { id: "categoria", header: "Categoría", sortValue: (f) => f.categoria ?? "GENERAL", cell: (f) => <span className="uppercase">{f.categoria ?? "GENERAL"}</span> },
    {
      id: "propiedad", header: "Propiedad", align: "center", sortValue: (f) => f.propiedad ?? "CONSIGNADO",
      cell: (f) => (
        <span
          title={f.propiedad === "PROPIO" ? "Propio (de la empresa)" : "Consignado (del operador)"}
          className={cn("inline-flex h-5 w-5 items-center justify-center rounded border text-[10.5px] font-semibold", f.propiedad === "PROPIO" ? "border-foreground/30 text-foreground" : "border-border text-muted-foreground")}
        >
          {f.propiedad === "PROPIO" ? "P" : "C"}
        </span>
      ),
    },
    ...(porObra ? [{ id: "obra", header: "Obra", sortValue: (f: Fila) => obraDe.get(f.almacenId) ?? "", cell: (f: Fila) => <StatusPill tone="danger" className="max-w-[160px] truncate">{obraDe.get(f.almacenId) ?? "—"}</StatusPill> }] : []),
    ...(porSerie ? [{ id: "serie", header: "Serie/Lote", sortValue: (f: Fila) => f.serie ?? "", cell: (f: Fila) => <span className="font-mono text-[12px]">{f.serie ?? "—"}</span> }] : []),
    { id: "fisico", header: "Físico", align: "right", sortValue: (f) => f.cantidad, cell: (f) => <span className="font-semibold tabular-nums">{num(f.cantidad)}</span> },
    {
      id: "reservado", header: "Reservado", align: "right", sortValue: (f) => f.reservado,
      cell: (f) => f.reservado > 0
        ? <button type="button" onClick={(e) => { e.stopPropagation(); verReservas(f); }} className="tabular-nums text-warn hover:underline" title="Ver documentos que lo reservan">{num(f.reservado)}</button>
        : <span className="tabular-nums text-muted-foreground">{num(0)}</span>,
    },
    { id: "transito", header: "En Tránsito", align: "right", sortValue: (f) => f.enTransito, cell: (f) => <span className={cn("tabular-nums", f.enTransito > 0 ? "text-info" : "text-muted-foreground")}>{num(f.enTransito)}</span> },
    { id: "disponible", header: "Disponible", align: "right", sortValue: (f) => f.disponible, cell: (f) => <span className={cn("tabular-nums", f.disponible > 0 ? "font-semibold text-ok" : "text-muted-foreground")}>{num(f.disponible)}</span> },
  ];

  const exportar = () => {
    const lista = sel.size ? visibles.filter((f) => sel.has(f.key)) : visibles;
    descargarCsv(
      `stock-${(almacen?.codigo ?? (general ? "general" : id)).toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`,
      [...(general ? ["Almacén"] : []), "Ubicación", "SKU", "Producto", "Unidad", "Categoría", ...(porObra ? ["Obra"] : []), ...(porSerie ? ["Serie"] : []), "Físico", "Reservado", "En tránsito", "Disponible"],
      lista.map((f) => [...(general ? [f.almacen] : []), codigoUbic(f.ubicacion), f.sku, f.nombre, f.udm ?? "UNIDADES", f.categoria ?? "GENERAL",
        ...(porObra ? [obraDe.get(f.almacenId) ?? ""] : []), ...(porSerie ? [f.serie ?? ""] : []), f.cantidad, f.reservado, f.enTransito, f.disponible]),
    );
  };

  const pill = (activo: boolean, onClick: () => void, texto: string) => (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={cn("h-7 rounded-md px-2.5 text-[11.5px] font-semibold transition-colors", activo ? "bg-primary text-primary-foreground" : "border border-border text-foreground hover:bg-accent")}>
      {texto}
    </button>
  );
  const titulo = general ? "Stock General" : almacen?.nombre ?? (esTecnico ? usuario?.almacenNombre : null) ?? (filas ? "Almacén" : "…");

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <Link href="/stock" className="mt-3 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Volver a Centros de Distribución">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Stock</p>
              <h1 className="truncate text-[18px] font-bold uppercase tracking-tight">{titulo}</h1>
              <p className="text-[12px] text-muted-foreground">{detallada ? "Vista detallada" : "Vista resumen"}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {esTecnico ? (
              <>
                <Button size="sm" onClick={() => setPidiendo(true)}><PackagePlus className="h-4 w-4" /> Pedir reabastecimiento</Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Más opciones"><MoreVertical className="h-4 w-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={exportar} disabled={!visibles.length}><Download className="h-4 w-4" /> Exportar</DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/solicitudes"><ListChecks className="h-4 w-4" /> Mis solicitudes</Link></DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : puedePedirPorTecnico ? (
              <Button size="sm" onClick={() => setPidiendo(true)}><PackagePlus className="h-4 w-4" /> Pedir reabastecimiento</Button>
            ) : esContrata && (
              <Button asChild size="sm">
                <Link href={`/transferencias/nuevo?tipo=CONSIGNACION_ENTREGADA&destino=${id}${almacen?.padreId ? `&origen=${almacen.padreId}` : ""}`}>
                  <PackagePlus className="h-4 w-4" /> Pedir reabastecimiento
                </Link>
              </Button>
            )}
            {!esTecnico && (
              <Button size="sm" variant="ghost" onClick={exportar} disabled={!visibles.length} aria-label="Exportar a CSV" title={sel.size ? `Exportar ${sel.size} seleccionado(s)` : "Exportar a CSV"}>
                <Download className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <DataTable
          columns={columnas}
          rows={visibles}
          getRowId={(f) => f.key}
          loading={filas === null || (porSerie && series === null)}
          defaultSort={{ id: "ubic", dir: "asc" }}
          pageSizes={[50, 100, 200]}
          seleccion={esContrata ? { ids: sel, onChange: setSel } : undefined}
          emptyMessage="Este almacén no tiene stock."
          dense
          toolbar={
            <>
              <select value={ubic} onChange={(e) => setUbic(e.target.value)} aria-label="Ubicación"
                className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[13px] outline-none sm:w-48">
                <option value="TODAS">Todas las ubicaciones</option>
                {ubicaciones.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o SKU..." aria-label="Buscar por nombre o SKU"
                  className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30" />
              </div>
              <div className="ml-auto flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                Desglosar:
                {pill(porSerie, () => setPorSerie((v) => !v), "Por Serie")}
                {(esContrata || general) && pill(porObra, () => setPorObra((v) => !v), "Por Obra")}
              </div>
            </>
          }
        />
      </PageBody>
      {reservasDe && <DialogoReservas fila={reservasDe} onCerrar={() => setReservasDe(null)} />}
      {/* Al enviar la solicitud se recarga el stock: lo pedido aparece "En tránsito" hasta que el técnico lo confirme */}
      {(esTecnico || puedePedirPorTecnico) && (
        <DialogoReabastecimiento
          abierto={pidiendo} onCerrar={() => setPidiendo(false)} onEnviado={() => setRecarga((x) => x + 1)}
          almacenId={esTecnico ? undefined : id} porTecnico={esTecnico}
        />
      )}
    </AppShell>
  );
}
