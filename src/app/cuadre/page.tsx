"use client";
// Cuadre por técnico: en un periodo, lo que cada técnico recibió, retiró a clientes, instaló en SOT y devolvió,
// y lo que debería tener ahora. Al abrir un técnico: producto por producto y sus equipos con serie (días en su poder).
import { useMemo, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { DataTable, PageBody, StatusPill, type Columna } from "@/components/lem/corp";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { descargarCsv, fechaDoc } from "@/lib/documentos-meta";
import { useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

interface FilaTecnico {
  id: string; nombre: string; almacen: string; zona: string | null;
  recibido: number; retirado: number; instalado: number; devuelto: number; enSuPoder: number; valor: number;
  equipos: number; diasEquipoMasAntiguo: number | null;
}
interface FilaProducto {
  productoId: string; sku: string; nombre: string; udm: string | null; precio: number; requiereSerie: boolean;
  inicial: number; recibido: number; retirado: number; instalado: number; devuelto: number; ajuste: number; final: number; reservado: number;
}
interface EquipoTec { id: string; serie: string; producto: string; ubicacion: string | null; desde: string; dias: number }
interface Resumen { ok: boolean; error?: string; tecnicos: FilaTecnico[] }
interface Detalle { ok: boolean; error?: string; tecnico: { id: string; nombre: string; almacen: string; zona: string | null }; productos: FilaProducto[]; equipos: EquipoTec[] }

/** Días que se consideran "mucho tiempo" con un equipo sin instalar */
const DIAS_ALERTA = 15;
const n = (x: number) => x.toLocaleString("es-PE");
const soles = (x: number) => `S/ ${x.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Fecha de hoy en Lima (AAAA-MM-DD) desplazada `dias` */
function diaLima(dias = 0) {
  return new Date(Date.now() + dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}
const PERIODOS = [
  { k: "mes", label: "Este mes", rango: () => ({ desde: `${diaLima().slice(0, 8)}01`, hasta: diaLima() }) },
  {
    k: "anterior", label: "Mes pasado",
    rango: () => {
      const [a, m] = diaLima().split("-").map(Number);
      const ini = new Date(Date.UTC(a, m - 2, 1)), fin = new Date(Date.UTC(a, m - 1, 0));
      return { desde: ini.toISOString().slice(0, 10), hasta: fin.toISOString().slice(0, 10) };
    },
  },
  { k: "90", label: "Últimos 90 días", rango: () => ({ desde: diaLima(-89), hasta: diaLima() }) },
] as const;

function Dias({ d }: { d: number | null }) {
  if (d === null) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("tabular-nums", d >= DIAS_ALERTA * 2 ? "font-semibold text-danger" : d >= DIAS_ALERTA ? "font-semibold text-warn" : "text-muted-foreground")}>{d} d</span>;
}

export default function CuadrePage() {
  const [periodo, setPeriodo] = useState<string>("mes");
  const [rango, setRango] = useState(() => PERIODOS[0].rango());
  const [abierto, setAbierto] = useState<string | null>(null);
  const url = `/api/v1/cuadre?desde=${rango.desde}&hasta=${rango.hasta}`;
  const { datos, error, cargando } = useDatos<Resumen>(url);
  const filas = useMemo(() => datos?.tecnicos ?? [], [datos]);
  const totalValor = filas.reduce((s, t) => s + t.valor, 0);

  const columnas: Columna<FilaTecnico>[] = [
    {
      id: "tec", header: "Técnico", hideable: false, sortValue: (t) => t.nombre,
      cell: (t) => <span className="block min-w-0"><span className="block truncate font-medium">{t.nombre}</span>{t.zona && <span className="block text-[11px] text-muted-foreground">{t.zona}</span>}</span>,
    },
    { id: "rec", header: "Recibió", align: "right", sortValue: (t) => t.recibido, cell: (t) => <span className="tabular-nums">{n(t.recibido)}</span> },
    { id: "ret", header: "Retiró", align: "right", sortValue: (t) => t.retirado, cell: (t) => <span className="tabular-nums">{n(t.retirado)}</span>, hidden: true },
    { id: "ins", header: "Instaló", align: "right", sortValue: (t) => t.instalado, cell: (t) => <span className="tabular-nums">{n(t.instalado)}</span> },
    { id: "dev", header: "Devolvió", align: "right", sortValue: (t) => t.devuelto, cell: (t) => <span className="tabular-nums">{n(t.devuelto)}</span> },
    { id: "pod", header: "Debería tener", align: "right", sortValue: (t) => t.enSuPoder, cell: (t) => <span className="font-semibold tabular-nums">{n(t.enSuPoder)}</span> },
    { id: "val", header: "Valor", align: "right", sortValue: (t) => t.valor, cell: (t) => <span className="tabular-nums">{soles(t.valor)}</span> },
    { id: "eq", header: "Equipos", align: "right", sortValue: (t) => t.equipos, cell: (t) => <span className="tabular-nums">{n(t.equipos)}</span> },
    { id: "dias", header: "Equipo más antiguo", align: "right", sortValue: (t) => t.diasEquipoMasAntiguo ?? -1, cell: (t) => <Dias d={t.equipos ? t.diasEquipoMasAntiguo : null} /> },
  ];

  const elegirPeriodo = (k: string) => {
    const p = PERIODOS.find((x) => x.k === k);
    setPeriodo(k);
    if (p) setRango(p.rango());
  };

  const exportar = () => descargarCsv(
    `cuadre-tecnicos-${rango.desde}-a-${rango.hasta}.csv`,
    ["Técnico", "Zona", "Recibió", "Retiró", "Instaló", "Devolvió", "Debería tener", "Valor (S/)", "Equipos con serie", "Equipo más antiguo (días)"],
    filas.map((t) => [t.nombre, t.zona ?? "", t.recibido, t.retirado, t.instalado, t.devuelto, t.enSuPoder, t.valor, t.equipos, t.equipos ? t.diasEquipoMasAntiguo ?? "" : ""]),
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Reportes</p>
            <h1 className="text-[18px] font-bold tracking-tight">Cuadre por técnico</h1>
            <p className="text-[12px] text-muted-foreground">Lo que cada técnico recibió, instaló en SOT y devolvió en el periodo, y lo que debería tener.</p>
          </div>
          <Button size="sm" variant="ghost" onClick={exportar} disabled={!filas.length} aria-label="Exportar a CSV" title="Exportar a CSV">
            <Download className="h-4 w-4" />
          </Button>
        </div>

        {/* Periodo */}
        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3">
          {PERIODOS.map((p) => (
            <button
              key={p.k} type="button" onClick={() => elegirPeriodo(p.k)} aria-pressed={periodo === p.k}
              className={cn("h-8 rounded-md px-3 text-[12.5px] font-medium transition-colors", periodo === p.k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
            >
              {p.label}
            </button>
          ))}
          <span className="ml-1 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <Input type="date" value={rango.desde} max={rango.hasta} onChange={(e) => { setPeriodo("otro"); setRango((r) => ({ ...r, desde: e.target.value || r.desde })); }} className="h-8 w-[140px] text-[12.5px]" aria-label="Desde" />
            a
            <Input type="date" value={rango.hasta} min={rango.desde} onChange={(e) => { setPeriodo("otro"); setRango((r) => ({ ...r, hasta: e.target.value || r.hasta })); }} className="h-8 w-[140px] text-[12.5px]" aria-label="Hasta" />
          </span>
          {filas.length > 0 && <span className="ml-auto text-[12px] text-muted-foreground">En poder de técnicos: <b className="font-semibold text-foreground tabular-nums">{soles(totalValor)}</b></span>}
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}

        <DataTable
          columns={columnas}
          rows={filas}
          getRowId={(t) => t.id}
          onRowClick={(t) => setAbierto(t.id)}
          loading={cargando}
          defaultSort={{ id: "tec", dir: "asc" }}
          pageSizes={[50, 100]}
          dense
          search={{ placeholder: "Buscar técnico…", match: (t, q) => `${t.nombre} ${t.zona ?? ""}`.toLowerCase().includes(q) }}
          emptyMessage={
            <span>
              Todavía no hay técnicos con almacén propio dentro de una zona.{" "}
              <Link href="/estructura" className="font-medium text-primary hover:underline">Créalos en Proyectos y almacenes</Link>.
            </span>
          }
        />
        <p className="mt-2 text-[11.5px] text-muted-foreground">
          «Debería tener» es lo que Pirwa registra en su poder al cierre del periodo. Si al contar lo que tiene no coincide, la diferencia se corrige con un ajuste.
        </p>
      </PageBody>

      <DetalleTecnico id={abierto} rango={rango} onCerrar={() => setAbierto(null)} />
    </AppShell>
  );
}

function DetalleTecnico({ id, rango, onCerrar }: { id: string | null; rango: { desde: string; hasta: string }; onCerrar: () => void }) {
  const { datos, error } = useDatos<Detalle>(id ? `/api/v1/cuadre?desde=${rango.desde}&hasta=${rango.hasta}&almacenId=${id}` : null);
  const t = datos?.tecnico;
  const valor = (datos?.productos ?? []).reduce((s, p) => s + Math.max(0, p.final) * p.precio, 0);

  const exportar = () => datos && descargarCsv(
    `cuadre-${(t?.nombre ?? "tecnico").toLowerCase().replace(/\s+/g, "-")}-${rango.desde}-a-${rango.hasta}.csv`,
    ["SKU", "Producto", "Unidad", "Saldo al inicio", "Recibió", "Retiró a clientes", "Instaló en SOT", "Devolvió", "Ajustes", "Debería tener", "En SOT por aprobar"],
    datos.productos.map((p) => [p.sku, p.nombre, p.udm ?? "UNIDADES", p.inicial, p.recibido, p.retirado, p.instalado, p.devuelto, p.ajuste, p.final, p.reservado]),
  );

  const num = (x: number, signo = "") => (x ? <span className="tabular-nums">{signo}{n(x)}</span> : <span className="text-muted-foreground/60">—</span>);

  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && onCerrar()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[760px]">
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="text-[16px]">{t?.nombre ?? "…"}</SheetTitle>
          <SheetDescription className="text-[12px]">
            {t ? `${t.zona ?? "Sin zona"} · del ${fechaDoc(`${rango.desde}T12:00:00`)} al ${fechaDoc(`${rango.hasta}T12:00:00`)}` : " "}
          </SheetDescription>
        </SheetHeader>

        {error ? (
          <p className="px-5 py-6 text-[13px] text-muted-foreground">No se pudo cargar: {error}</p>
        ) : !datos ? (
          <div className="px-5 py-5"><EsqueletoLista filas={6} alto="h-9" /></div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
              <p className="text-[12.5px] text-muted-foreground">Valor en su poder: <b className="font-semibold text-foreground tabular-nums">{soles(valor)}</b></p>
              <div className="flex gap-2">
                <Button asChild size="sm" variant="outline"><Link href={`/stock/${datos.tecnico.id}`}>Ver su stock</Link></Button>
                <Button size="sm" variant="ghost" onClick={exportar} aria-label="Exportar a CSV" title="Exportar a CSV"><Download className="h-4 w-4" /></Button>
              </div>
            </div>

            {/* Producto por producto */}
            <div className="px-5 py-3">
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full min-w-[640px] text-[12.5px]">
                  <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                    <tr className="[&>th]:px-2.5 [&>th]:py-2 [&>th]:font-medium">
                      <th className="text-left">Producto</th>
                      <th className="text-right">Inicio</th>
                      <th className="text-right">Recibió</th>
                      <th className="text-right">Retiró</th>
                      <th className="text-right">Instaló</th>
                      <th className="text-right">Devolvió</th>
                      <th className="text-right">Ajustes</th>
                      <th className="text-right text-foreground">Debería tener</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {datos.productos.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">Sin material en este periodo.</td></tr>}
                    {datos.productos.map((p) => (
                      <tr key={p.productoId} className="[&>td]:px-2.5 [&>td]:py-2">
                        <td className="max-w-[220px]">
                          <span className="block truncate">{p.nombre}</span>
                          <span className="block font-mono text-[10.5px] text-muted-foreground">{p.sku}{p.reservado ? ` · ${n(p.reservado)} en SOT por aprobar` : ""}</span>
                        </td>
                        <td className="text-right">{num(p.inicial)}</td>
                        <td className="text-right">{num(p.recibido, "+")}</td>
                        <td className="text-right">{num(p.retirado, "+")}</td>
                        <td className="text-right">{num(p.instalado, "−")}</td>
                        <td className="text-right">{num(p.devuelto, "−")}</td>
                        <td className="text-right">{p.ajuste ? <span className="tabular-nums">{p.ajuste > 0 ? "+" : "−"}{n(Math.abs(p.ajuste))}</span> : <span className="text-muted-foreground/60">—</span>}</td>
                        <td className="text-right font-semibold tabular-nums">{n(p.final)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Equipos con serie */}
            <div className="px-5 pb-5 pt-2">
              <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Equipos con serie en su poder · {datos.equipos.length}</p>
              {datos.equipos.length === 0 ? (
                <p className="rounded-md border border-dashed border-border px-3 py-5 text-center text-[12.5px] text-muted-foreground">No tiene equipos con serie.</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {datos.equipos.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-3 py-2 text-[12.5px]">
                      <span className="w-[150px] shrink-0 truncate font-mono font-semibold">{e.serie}</span>
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{e.producto}</span>
                      {e.ubicacion === "RETIRO" && <StatusPill tone="warn">Retirado · devolver</StatusPill>}
                      <span className="hidden text-[11.5px] text-muted-foreground sm:inline">desde {fechaDoc(e.desde)}</span>
                      <span className="w-12 text-right"><Dias d={e.dias} /></span>
                    </li>
                  ))}
                </ul>
              )}
              {datos.equipos.some((e) => e.dias >= DIAS_ALERTA) && (
                <p className="mt-2 text-[11.5px] text-muted-foreground">En color: equipos con {DIAS_ALERTA} días o más en su poder sin instalarse ni devolverse.</p>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
