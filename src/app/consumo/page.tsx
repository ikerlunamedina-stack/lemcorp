"use client";
// Consumo por SOT: SOT liquidadas en el periodo con lo instalado (material y equipos con serie), lo retirado
// y su valor. Exporta el detalle (una fila por producto de cada SOT) para cuadrar con el operador.
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Download } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { DataTable, PageBody, selectCorp, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { descargarCsv, fechaDoc } from "@/lib/documentos-meta";
import { useDatos } from "@/lib/hooks/use-datos";
import { PERIODOS } from "@/lib/periodos";
import { cn } from "@/lib/utils";

interface Material { sku: string; nombre: string; udm: string | null; cantidad: number; series: string[]; precio: number; valor: number }
interface Fila {
  id: string; numero: string; fecha: string | null; tecnico: string; tecnicoId: string; servicio: string | null;
  cliente: string | null; documentoCliente: string | null; direccion: string | null; acta: string | null;
  materiales: Material[]; retiros: { sku: string; nombre: string; cantidad: number; series: string[] }[]; equipos: number; valor: number;
}
interface Datos {
  ok: boolean; error?: string; filas: Fila[]; total: number; tope: number;
  resumen: { sots: number; valor: number; equipos: number; retirados: number; productos: { nombre: string; sku: string; udm: string | null; cantidad: number; valor: number }[] };
  opciones: { tecnicos: { id: string; nombre: string }[] };
}

const n = (x: number) => x.toLocaleString("es-PE");
const soles = (x: number) => `S/ ${x.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ConsumoPage() {
  const [periodo, setPeriodo] = useState<string>("mes");
  const [rango, setRango] = useState(() => PERIODOS[0].rango());
  const [tecnico, setTecnico] = useState("");
  const [abierto, setAbierto] = useState<Fila | null>(null);
  const url = `/api/v1/consumo?desde=${rango.desde}&hasta=${rango.hasta}${tecnico ? `&almacenId=${tecnico}` : ""}`;
  const { datos, error, cargando } = useDatos<Datos>(url);
  const filas = useMemo(() => datos?.filas ?? [], [datos]);
  const r = datos?.resumen;

  const columnas: Columna<Fila>[] = [
    { id: "sot", header: "SOT", hideable: false, sortValue: (f) => f.numero, cell: (f) => <span className="font-mono text-[12.5px] font-semibold">{f.numero}</span> },
    { id: "fecha", header: "Liquidada", sortValue: (f) => f.fecha ?? "", cell: (f) => <span className="tabular-nums text-muted-foreground">{fechaDoc(f.fecha)}</span> },
    { id: "tec", header: "Técnico", sortValue: (f) => f.tecnico, cell: (f) => f.tecnico },
    { id: "srv", header: "Servicio", sortValue: (f) => f.servicio ?? "", cell: (f) => <span className="block max-w-[220px] truncate text-muted-foreground" title={f.servicio ?? ""}>{f.servicio ?? "—"}</span> },
    { id: "cli", header: "Cliente", sortValue: (f) => f.cliente ?? "", cell: (f) => <span className="block max-w-[180px] truncate">{f.cliente ?? "—"}</span>, hidden: true },
    { id: "eq", header: "Equipos", align: "right", sortValue: (f) => f.equipos, cell: (f) => <span className="tabular-nums">{f.equipos || "—"}</span> },
    { id: "val", header: "Valor", align: "right", sortValue: (f) => f.valor, cell: (f) => <span className="font-semibold tabular-nums">{soles(f.valor)}</span> },
  ];

  const exportar = () => descargarCsv(
    `consumo-por-sot-${rango.desde}-a-${rango.hasta}.csv`,
    ["SOT", "Fecha liquidación", "Técnico", "Servicio", "Cliente", "DNI/RUC cliente", "Dirección", "Acta", "Movimiento", "SKU", "Producto", "Unidad", "Cantidad", "Series", "Precio", "Valor"],
    filas.flatMap((f) => [
      ...f.materiales.map((m) => [f.numero, fechaDoc(f.fecha), f.tecnico, f.servicio ?? "", f.cliente ?? "", f.documentoCliente ?? "", f.direccion ?? "", f.acta ?? "", "Instalado", m.sku, m.nombre, m.udm ?? "", m.cantidad, m.series.join(" "), m.precio, m.valor]),
      ...f.retiros.map((x) => [f.numero, fechaDoc(f.fecha), f.tecnico, f.servicio ?? "", f.cliente ?? "", f.documentoCliente ?? "", f.direccion ?? "", f.acta ?? "", "Retirado", x.sku, x.nombre, "", x.cantidad, x.series.join(" "), "", ""]),
    ]),
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Reportes</p>
            <h1 className="text-[18px] font-bold tracking-tight">Consumo por SOT</h1>
            <p className="text-[12px] text-muted-foreground">Material y equipos instalados en cada SOT liquidada, con su valor. Para cuadrar con el operador.</p>
          </div>
          <Button size="sm" variant="outline" onClick={exportar} disabled={!filas.length}>
            <Download className="h-4 w-4" /> Exportar detalle
          </Button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3">
          {PERIODOS.map((p) => (
            <button
              key={p.k} type="button" aria-pressed={periodo === p.k} onClick={() => { setPeriodo(p.k); setRango(p.rango()); }}
              className={cn("h-8 rounded-md px-3 text-[12.5px] font-medium transition-colors", periodo === p.k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
            >
              {p.label}
            </button>
          ))}
          <span className="ml-1 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <Input type="date" value={rango.desde} max={rango.hasta} onChange={(e) => { setPeriodo("otro"); setRango((x) => ({ ...x, desde: e.target.value || x.desde })); }} className="h-8 w-[140px] text-[12.5px]" aria-label="Desde" />
            a
            <Input type="date" value={rango.hasta} min={rango.desde} onChange={(e) => { setPeriodo("otro"); setRango((x) => ({ ...x, hasta: e.target.value || x.hasta })); }} className="h-8 w-[140px] text-[12.5px]" aria-label="Hasta" />
          </span>
          <select value={tecnico} onChange={(e) => setTecnico(e.target.value)} className={cn(selectCorp, "h-8 w-full sm:ml-auto sm:w-52")} aria-label="Técnico">
            <option value="">Todos los técnicos</option>
            {datos?.opciones.tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}

        {r && (
          <div className="mb-3 grid gap-3 lg:grid-cols-[1fr_320px]">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
              {[
                { k: "SOT liquidadas", v: n(r.sots) },
                { k: "Valor instalado", v: soles(r.valor) },
                { k: "Equipos instalados", v: n(r.equipos) },
                { k: "Retirados al cliente", v: n(r.retirados) },
              ].map((x) => (
                <div key={x.k} className="bg-card px-4 py-3">
                  <p className="text-[11.5px] text-muted-foreground">{x.k}</p>
                  <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{x.v}</p>
                </div>
              ))}
            </div>
            <div className="rounded-lg border border-border bg-card px-4 py-3">
              <p className="mb-1.5 text-[11.5px] text-muted-foreground">Lo más usado</p>
              {r.productos.length === 0 ? <p className="text-[12.5px] text-muted-foreground">—</p> : (
                <ul className="space-y-1 text-[12.5px]">
                  {r.productos.slice(0, 4).map((p) => (
                    <li key={p.sku} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{p.nombre}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{n(p.cantidad)} {(p.udm ?? "und").toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <DataTable
          columns={columnas}
          rows={filas}
          getRowId={(f) => f.id}
          onRowClick={(f) => setAbierto(f)}
          loading={cargando}
          defaultSort={{ id: "fecha", dir: "desc" }}
          pageSizes={[50, 100, 200]}
          dense
          search={{ placeholder: "Buscar SOT, técnico o cliente…", match: (f, q) => `${f.numero} ${f.tecnico} ${f.cliente ?? ""}`.toLowerCase().includes(q) }}
          emptyMessage="No hay SOT liquidadas en este periodo."
        />
        {datos && datos.total > datos.tope && (
          <p className="mt-2 text-[12px] text-muted-foreground">Se muestran las {n(datos.tope)} SOT más recientes de {n(datos.total)}: acorta el periodo o filtra por técnico.</p>
        )}
      </PageBody>

      <Sheet open={!!abierto} onOpenChange={(v) => !v && setAbierto(null)}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[520px]">
          {abierto && (
            <>
              <SheetHeader className="border-b border-border px-5 py-4 text-left">
                <SheetTitle className="font-mono text-[17px]">SOT {abierto.numero}</SheetTitle>
                <SheetDescription className="text-[12px]">{abierto.servicio ?? "Sin servicio"} · liquidada el {fechaDoc(abierto.fecha)}</SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-border px-5 py-4 text-[12.5px]">
                  <div><dt className="text-muted-foreground">Técnico</dt><dd className="mt-0.5 font-medium">{abierto.tecnico}</dd></div>
                  <div><dt className="text-muted-foreground">Cliente</dt><dd className="mt-0.5">{abierto.cliente ?? "—"}{abierto.documentoCliente ? ` · ${abierto.documentoCliente}` : ""}</dd></div>
                  <div className="col-span-2"><dt className="text-muted-foreground">Dirección</dt><dd className="mt-0.5">{abierto.direccion ?? "—"}</dd></div>
                  {abierto.acta && <div><dt className="text-muted-foreground">Acta</dt><dd className="mt-0.5 font-mono">{abierto.acta}</dd></div>}
                </dl>
                <div className="px-5 py-4">
                  <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Instalado</p>
                  <ul className="divide-y divide-border rounded-md border border-border text-[12.5px]">
                    {abierto.materiales.map((m, i) => (
                      <li key={i} className="flex items-start justify-between gap-3 px-3 py-2">
                        <span className="min-w-0">
                          <span className="block truncate">{m.nombre}</span>
                          {m.series.length > 0 && <span className="block truncate font-mono text-[11px] text-muted-foreground">{m.series.join(", ")}</span>}
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span className="block font-semibold">{n(m.cantidad)} {(m.udm ?? "und").toLowerCase()}</span>
                          <span className="block text-[11px] text-muted-foreground">{soles(m.valor)}</span>
                        </span>
                      </li>
                    ))}
                    <li className="flex justify-between px-3 py-2 font-semibold"><span>Total</span><span className="tabular-nums">{soles(abierto.valor)}</span></li>
                  </ul>
                  {abierto.retiros.length > 0 && (
                    <>
                      <p className="mb-2 mt-4 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Retirado al cliente</p>
                      <ul className="divide-y divide-border rounded-md border border-border text-[12.5px]">
                        {abierto.retiros.map((x, i) => (
                          <li key={i} className="flex justify-between gap-3 px-3 py-2">
                            <span className="min-w-0"><span className="block truncate">{x.nombre}</span>{x.series.length > 0 && <span className="block truncate font-mono text-[11px] text-muted-foreground">{x.series.join(", ")}</span>}</span>
                            <span className="shrink-0 font-semibold tabular-nums">{n(x.cantidad)}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <Link href={`/liquidaciones/${abierto.id}`} className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
                    Ver la liquidación <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
