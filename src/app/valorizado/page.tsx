"use client";
// Stock valorizado a una fecha: cuánto había en cada almacén y en cada técnico al cierre de ese día,
// con su valor separado en propio y consignado. Exporta el detalle por producto.
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { DataTable, PageBody, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { descargarCsv, fechaDoc } from "@/lib/documentos-meta";
import { useDatos } from "@/lib/hooks/use-datos";
import { diaLima } from "@/lib/periodos";

interface Prod { sku: string; nombre: string; udm: string | null; propiedad: string; cantidad: number; precio: number; valor: number }
interface Alm { id: string; nombre: string; codigo: string | null; esTecnico: boolean; zona: string | null; activo: boolean; unidades: number; valorPropio: number; valorConsignado: number; valor: number; productos: Prod[] }
interface Datos { ok: boolean; error?: string; fecha: string; almacenes: Alm[]; totales: { valor: number; propio: number; consignado: number; unidades: number; enTecnicos: number }; negativos: string[] }

const n = (x: number) => x.toLocaleString("es-PE");
const soles = (x: number) => `S/ ${x.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ValorizadoPage() {
  const [fecha, setFecha] = useState(() => diaLima());
  const [abierto, setAbierto] = useState<Alm | null>(null);
  const { datos, error, cargando } = useDatos<Datos>(`/api/v1/valorizado?fecha=${fecha}`);
  const filas = useMemo(() => datos?.almacenes ?? [], [datos]);
  const t = datos?.totales;

  const columnas: Columna<Alm>[] = [
    {
      id: "alm", header: "Almacén", hideable: false, sortValue: (a) => a.nombre,
      cell: (a) => <span className="block min-w-0"><span className="block truncate font-medium">{a.nombre}</span><span className="block text-[11px] text-muted-foreground">{a.esTecnico ? `Técnico · ${a.zona ?? "sin zona"}` : "Almacén de zona"}{a.activo ? "" : " · inactivo"}</span></span>,
    },
    { id: "und", header: "Unidades", align: "right", sortValue: (a) => a.unidades, cell: (a) => <span className="tabular-nums">{n(a.unidades)}</span> },
    { id: "pro", header: "Propio", align: "right", sortValue: (a) => a.valorPropio, cell: (a) => <span className="tabular-nums text-muted-foreground">{soles(a.valorPropio)}</span> },
    { id: "con", header: "Consignado", align: "right", sortValue: (a) => a.valorConsignado, cell: (a) => <span className="tabular-nums text-muted-foreground">{soles(a.valorConsignado)}</span> },
    { id: "val", header: "Total", align: "right", sortValue: (a) => a.valor, cell: (a) => <span className="font-semibold tabular-nums">{soles(a.valor)}</span> },
  ];

  const exportar = () => descargarCsv(
    `stock-valorizado-${fecha}.csv`,
    ["Almacén", "Tipo", "Zona", "SKU", "Producto", "Unidad", "Propiedad", "Cantidad", "Precio", "Valor"],
    filas.flatMap((a) => a.productos.map((p) => [a.nombre, a.esTecnico ? "Técnico" : "Almacén", a.zona ?? "", p.sku, p.nombre, p.udm ?? "", p.propiedad === "PROPIO" ? "Propio" : "Consignado", p.cantidad, p.precio, p.valor])),
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Reportes</p>
            <h1 className="text-[18px] font-bold tracking-tight">Stock valorizado</h1>
            <p className="text-[12px] text-muted-foreground">Cuánto había en cada almacén y en cada técnico al cierre del día elegido, separado en propio y consignado.</p>
          </div>
          <Button size="sm" variant="outline" onClick={exportar} disabled={!filas.length}><Download className="h-4 w-4" /> Exportar detalle</Button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3 text-[12.5px] text-muted-foreground">
          Al cierre del
          <Input type="date" value={fecha} max={diaLima()} onChange={(e) => setFecha(e.target.value || diaLima())} className="h-8 w-[150px] text-[12.5px]" aria-label="Fecha" />
          {fecha !== diaLima() && <button type="button" onClick={() => setFecha(diaLima())} className="font-medium text-primary hover:underline">Hoy</button>}
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
        {datos && datos.negativos.length > 0 && (
          <p className="mb-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px]">
            Hay cantidades negativas a esa fecha (movimientos registrados fuera de orden): {datos.negativos.slice(0, 3).join(" · ")}{datos.negativos.length > 3 ? "…" : ""}
          </p>
        )}

        {t && (
          <div className="mb-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
            {[
              { k: "Valor total", v: soles(t.valor) },
              { k: "Propio", v: soles(t.propio) },
              { k: "Consignado", v: soles(t.consignado) },
              { k: "En poder de técnicos", v: soles(t.enTecnicos) },
            ].map((x) => (
              <div key={x.k} className="bg-card px-4 py-3">
                <p className="text-[11.5px] text-muted-foreground">{x.k}</p>
                <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{x.v}</p>
              </div>
            ))}
          </div>
        )}

        <DataTable
          columns={columnas}
          rows={filas}
          getRowId={(a) => a.id}
          onRowClick={(a) => setAbierto(a)}
          loading={cargando}
          defaultSort={{ id: "val", dir: "desc" }}
          pageSizes={[50, 100]}
          dense
          search={{ placeholder: "Buscar almacén o técnico…", match: (a, q) => `${a.nombre} ${a.zona ?? ""} ${a.codigo ?? ""}`.toLowerCase().includes(q) }}
          emptyMessage="No había stock en esa fecha."
        />
        <p className="mt-2 text-[11.5px] text-muted-foreground">El valor usa el precio actual de cada producto. Las cantidades salen de los documentos validados hasta ese día.</p>
      </PageBody>

      <Sheet open={!!abierto} onOpenChange={(v) => !v && setAbierto(null)}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-[520px]">
          {abierto && (
            <>
              <SheetHeader className="border-b border-border px-5 py-4 text-left">
                <SheetTitle className="text-[16px]">{abierto.nombre}</SheetTitle>
                <SheetDescription className="text-[12px]">Al cierre del {fechaDoc(`${fecha}T12:00:00`)} · {soles(abierto.valor)}</SheetDescription>
              </SheetHeader>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <ul className="divide-y divide-border rounded-md border border-border text-[12.5px]">
                  {abierto.productos.map((p) => (
                    <li key={p.sku} className="flex items-start justify-between gap-3 px-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate">{p.nombre}</span>
                        <span className="block font-mono text-[10.5px] text-muted-foreground">{p.sku} · {p.propiedad === "PROPIO" ? "Propio" : "Consignado"}</span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block font-semibold">{n(p.cantidad)} {(p.udm ?? "und").toLowerCase()}</span>
                        <span className="block text-[11px] text-muted-foreground">{soles(p.valor)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
