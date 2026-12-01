"use client";
// Equipos y series: routers, ONT, decodificadores, antenas… Buscar por serie o MAC, ver dónde está cada equipo
// y su historial completo (recibido, entregado al técnico, instalado en SOT, retirado, devuelto al operador).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileSpreadsheet, Search } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DialogoMacs } from "@/components/lem/dialogo-macs";
import { Button } from "@/components/ui/button";
import { DataTable, PageBody, StatusPill, selectCorp, type Columna, type Tono } from "@/components/lem/corp";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fechaDoc } from "@/lib/documentos-meta";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

type Estado = "DISPONIBLE" | "DESPACHADO" | "EN_RETIRO" | "AVERIADO";
const ESTADOS: { k: Estado; label: string; tone: Tono }[] = [
  { k: "DISPONIBLE", label: "Disponibles", tone: "ok" },
  { k: "DESPACHADO", label: "Instalados", tone: "neutral" },
  { k: "EN_RETIRO", label: "Por devolver", tone: "warn" },
  { k: "AVERIADO", label: "Averiados", tone: "danger" },
];
const META_ESTADO = Object.fromEntries(ESTADOS.map((e) => [e.k, e])) as Record<Estado, (typeof ESTADOS)[number]>;
const ETIQUETA_ESTADO: Record<Estado, string> = { DISPONIBLE: "Disponible", DESPACHADO: "Instalado", EN_RETIRO: "Por devolver", AVERIADO: "Averiado" };

interface EquipoFila {
  id: string; serie: string; mac: string | null; cmMac: string | null; mtaMac: string | null; modelo: string; estado: Estado; updatedAt: string;
  producto: { id: string; sku: string; nombre: string } | null;
  almacen: { id: string; nombre: string } | null; ubicacion: { ruta: string } | null; persona: { nombre: string } | null;
}
interface Lista {
  ok: boolean; error?: string; equipos: EquipoFila[]; total: number; tope: number;
  conteo: Partial<Record<Estado, number>>;
  opciones: { almacenes: { id: string; nombre: string }[]; productos: { id: string; nombre: string; sku: string }[] };
}
interface Evento { fecha: string; titulo: string; detalle: string | null; referencia: string | null; href: string | null; estado: string; pendiente: boolean; antiguo: boolean }
interface Historial {
  ok: boolean; error?: string;
  equipo: EquipoFila & { ua: string | null; observacion: string | null; createdAt: string; antiguo: boolean };
  eventos: Evento[];
}

const donde = (e: EquipoFila) =>
  e.almacen ? `${e.almacen.nombre}${e.ubicacion ? ` · ${e.ubicacion.ruta.split("/").pop()}` : ""}` : e.persona ? `Fuera del almacén · ${e.persona.nombre}` : "Fuera del almacén";
const macDe = (e: EquipoFila) => e.mac || e.cmMac || e.mtaMac || null;
const ESTADO_DOC: Record<string, string> = { BORRADOR: "Borrador", EN_REVISION: "En revisión", LISTO: "Aprobado", PENDIENTE: "SOT por llenar", LISTA: "SOT en aprobación" };

export default function EquiposPage() {
  const [q, setQ] = useState("");
  const [qListo, setQListo] = useState("");
  const [estado, setEstado] = useState<Estado | "">("");
  const [almacenId, setAlmacenId] = useState("");
  const [productoId, setProductoId] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [cargandoMacs, setCargandoMacs] = useState(false);
  const { usuario } = useAuth();
  const puedeMacs = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR" || usuario?.rol === "ALMACENERO";

  // La búsqueda se manda al servidor cuando dejas de escribir (no en cada tecla)
  useEffect(() => {
    const t = setTimeout(() => setQListo(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const url = useMemo(() => {
    const p = new URLSearchParams();
    if (qListo) p.set("q", qListo);
    if (estado) p.set("estado", estado);
    if (almacenId) p.set("almacenId", almacenId);
    if (productoId) p.set("productoId", productoId);
    return `/api/v1/equipos/lista${p.size ? `?${p}` : ""}`;
  }, [qListo, estado, almacenId, productoId]);
  const { datos, error, cargando, recargar } = useDatos<Lista>(url);
  const conteo = datos?.conteo ?? {};
  const totalTodos = ESTADOS.reduce((s, e) => s + (conteo[e.k] ?? 0), 0);

  const columnas: Columna<EquipoFila>[] = [
    { id: "serie", header: "Serie", cell: (e) => <span className="font-mono text-[12.5px] font-semibold">{e.serie}</span>, sortValue: (e) => e.serie, hideable: false },
    { id: "mac", header: "MAC", cell: (e) => <span className="font-mono text-[12px] text-muted-foreground">{macDe(e) ?? "—"}</span>, sortValue: (e) => macDe(e) },
    {
      id: "producto", header: "Producto",
      cell: (e) => (
        <span className="block min-w-0">
          <span className="block truncate">{e.producto?.nombre ?? e.modelo}</span>
          {e.producto && <span className="block font-mono text-[11px] text-muted-foreground">{e.producto.sku}</span>}
        </span>
      ),
      sortValue: (e) => e.producto?.nombre ?? e.modelo,
    },
    { id: "estado", header: "Estado", cell: (e) => <StatusPill tone={META_ESTADO[e.estado].tone}>{ETIQUETA_ESTADO[e.estado]}</StatusPill>, sortValue: (e) => e.estado },
    { id: "donde", header: "Dónde está", cell: (e) => <span className="text-[12.5px]">{donde(e)}</span>, sortValue: (e) => donde(e) },
    { id: "act", header: "Último cambio", cell: (e) => <span className="tabular-nums text-muted-foreground">{fechaDoc(e.updatedAt)}</span>, sortValue: (e) => e.updatedAt, align: "right" },
  ];

  const pill = (activo: boolean, onClick: () => void, texto: string, n?: number) => (
    <button
      type="button" onClick={onClick} aria-pressed={activo}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors",
        activo ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {texto}{n !== undefined && <span className={cn("tabular-nums", activo ? "text-background/70" : "text-muted-foreground/80")}>{n.toLocaleString("es-PE")}</span>}
    </button>
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Inventario</p>
            <h1 className="text-[18px] font-bold tracking-tight">Equipos y series</h1>
            <p className="text-[12px] text-muted-foreground">Routers, ONT, decodificadores y antenas: busca por serie o MAC y mira dónde está cada uno y por dónde pasó.</p>
          </div>
          {puedeMacs && (
            <Button size="sm" variant="outline" onClick={() => setCargandoMacs(true)}>
              <FileSpreadsheet className="h-4 w-4" /> Completar MAC desde Excel
            </Button>
          )}
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-1 border-b border-border pb-3">
          {pill(estado === "", () => setEstado(""), "Todos", totalTodos)}
          {ESTADOS.map((e) => <span key={e.k}>{pill(estado === e.k, () => setEstado(e.k), e.label, conteo[e.k] ?? 0)}</span>)}
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}

        <DataTable
          exportar="equipos-y-series"
          columns={columnas}
          rows={datos?.equipos ?? []}
          getRowId={(e) => e.id}
          onRowClick={(e) => setAbierto(e.id)}
          loading={cargando}
          defaultSort={{ id: "act", dir: "desc" }}
          pageSizes={[50, 100, 200]}
          dense
          emptyMessage={qListo ? `No hay equipos con «${qListo}» en la serie o MAC.` : "No hay equipos con estos filtros."}
          toolbar={
            <>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Serie o MAC…" className="h-8 pl-8 text-[13px]" aria-label="Buscar por serie o MAC" />
              </div>
              <select value={almacenId} onChange={(e) => setAlmacenId(e.target.value)} className={cn(selectCorp, "h-8 w-full sm:w-52")} aria-label="Almacén">
                <option value="">Todos los almacenes</option>
                {datos?.opciones.almacenes.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
              </select>
              <select value={productoId} onChange={(e) => setProductoId(e.target.value)} className={cn(selectCorp, "h-8 w-full sm:w-52")} aria-label="Producto">
                <option value="">Todos los productos</option>
                {datos?.opciones.productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </>
          }
        />
        {datos && datos.total > datos.tope && (
          <p className="mt-2 text-[12px] text-muted-foreground">
            Se muestran los {datos.tope.toLocaleString("es-PE")} equipos con cambios más recientes de {datos.total.toLocaleString("es-PE")}. Busca por serie o usa los filtros para encontrar uno en particular.
          </p>
        )}
      </PageBody>

      <DetalleEquipo id={abierto} onCerrar={() => setAbierto(null)} />
      <DialogoMacs abierto={cargandoMacs} onCerrar={() => setCargandoMacs(false)} onGuardado={() => { olvidarDatos("/api/v1/equipos"); recargar(); }} />
    </AppShell>
  );
}

function DetalleEquipo({ id, onCerrar }: { id: string | null; onCerrar: () => void }) {
  const { datos, error } = useDatos<Historial>(id ? `/api/v1/equipos/${id}` : null);
  const e = datos?.equipo;
  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[460px]">
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-mono text-[17px]">{e?.serie ?? "…"}</SheetTitle>
          <SheetDescription className="text-[12.5px]">{e ? (e.producto?.nombre ?? e.modelo) : " "}</SheetDescription>
        </SheetHeader>

        {error ? (
          <p className="px-5 py-6 text-[13px] text-muted-foreground">No se pudo cargar: {error}</p>
        ) : !e ? (
          <div className="px-5 py-5"><EsqueletoLista filas={5} alto="h-10" /></div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {/* Datos del equipo */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-border px-5 py-4 text-[12.5px]">
              <div>
                <dt className="text-muted-foreground">Estado</dt>
                <dd className="mt-0.5"><StatusPill tone={META_ESTADO[e.estado].tone}>{ETIQUETA_ESTADO[e.estado]}</StatusPill></dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Dónde está</dt>
                <dd className="mt-0.5 font-medium">{donde(e)}</dd>
              </div>
              {e.mac && <Dato k="MAC" v={e.mac} mono />}
              {e.cmMac && <Dato k="CM MAC" v={e.cmMac} mono />}
              {e.mtaMac && <Dato k="MTA MAC" v={e.mtaMac} mono />}
              {e.ua && <Dato k="UA" v={e.ua} mono />}
              {e.producto && <Dato k="SKU" v={e.producto.sku} mono />}
              {e.observacion && <div className="col-span-2"><dt className="text-muted-foreground">Observación</dt><dd className="mt-0.5">{e.observacion}</dd></div>}
            </dl>

            {/* Historial */}
            <div className="px-5 py-4">
              <p className="mb-3 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Historial</p>
              <ol className="relative">
                {datos.eventos.map((ev, i) => (
                  <li key={i} className="relative pb-4 pl-6 last:pb-0">
                    {i < datos.eventos.length - 1 && <span className="absolute left-[5px] top-3 h-full w-px bg-border" aria-hidden="true" />}
                    <span
                      className={cn("absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full border-2", ev.pendiente ? "border-muted-foreground/50 bg-card" : i === 0 ? "border-primary bg-primary" : "border-muted-foreground/60 bg-muted-foreground/60")}
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-[13px] font-medium leading-snug">{ev.titulo}</p>
                      <span className="text-[11.5px] tabular-nums text-muted-foreground">{fechaDoc(ev.fecha)}</span>
                    </div>
                    {ev.detalle && <p className="mt-0.5 text-[12px] text-muted-foreground">{ev.detalle}</p>}
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px]">
                      {ev.pendiente && <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">Pendiente · {ESTADO_DOC[ev.estado] ?? ev.estado}</span>}
                      {ev.antiguo && <span className="text-muted-foreground">Sistema anterior</span>}
                      {ev.href && (
                        <Link href={ev.href} className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline">
                          {ev.referencia ?? "Ver"} <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Dato({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className={cn("mt-0.5 truncate", mono && "font-mono text-[12px]")} title={v}>{v}</dd>
    </div>
  );
}
