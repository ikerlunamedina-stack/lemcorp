"use client";
// Kardex: historial de entradas y salidas validadas de un producto, en toda la empresa o en un almacén
// (zona o técnico), con el saldo después de cada movimiento.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, Download, History, Package } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Combo } from "@/components/lem/combo";
import { DataTable, Field, KpiCard, PageBody, PageHeader, StatusPill, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { CLASES, TIPO_OPERACION, descargarCsv, type ClaseDoc, type TipoMov, type TipoOperacionDoc } from "@/lib/documentos-meta";
import type { AlmacenResumen } from "@/lib/stock-tipos";
import { cn } from "@/lib/utils";

interface ProductoOpt { id: string; sku: string; nombre: string; activo: boolean }
interface Fila {
  id: string; movimientoId: string; tipo: TipoMov; referencia: string | null; tipoOperacion: TipoOperacionDoc | null; fecha: string;
  origen: string | null; destino: string | null; persona: string | null; documento: string | null; usuario: string | null;
  anterior: boolean; entrada: number; salida: number; series: string[]; saldo: number;
}
interface Kardex {
  producto: { id: string; sku: string; nombre: string; udm: string | null; requiereSerie: boolean };
  almacen: { id: string; nombre: string; codigo: string | null } | null;
  stockActual: number; truncado: boolean; totales: { entradas: number; salidas: number }; filas: Fila[];
}

const CLASE_DE_TIPO: Record<TipoMov, ClaseDoc> = { ENTRADA: "recepciones", TRANSFERENCIA: "transferencias", SALIDA: "salidas", AJUSTE: "ajustes" };
const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const operacion = (f: Fila) => (f.tipoOperacion ? TIPO_OPERACION[f.tipoOperacion] : CLASES[CLASE_DE_TIPO[f.tipo]].singular);

function leerParametros() {
  if (typeof window === "undefined") return { producto: "", almacen: "" };
  const q = new URLSearchParams(window.location.search);
  return { producto: q.get("producto") ?? "", almacen: q.get("almacen") ?? "" };
}

export default function KardexPage() {
  const { usuario } = useAuth();
  const esAlmacenero = usuario?.rol === "ALMACENERO";
  const [productos, setProductos] = useState<ProductoOpt[]>([]);
  const [almacenes, setAlmacenes] = useState<AlmacenResumen[]>([]);
  const [productoId, setProductoId] = useState("");
  const [almacenId, setAlmacenId] = useState("");
  const [kardex, setKardex] = useState<Kardex | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    const p = leerParametros();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- selección inicial desde la dirección (?producto=&almacen=)
    setProductoId(p.producto);
    setAlmacenId(p.almacen);
    Promise.all([
      fetch("/api/v1/productos", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/stock/resumen", { cache: "no-store" }).then((r) => r.json()),
    ]).then(([pr, al]) => {
      setProductos(pr.productos ?? []);
      setAlmacenes(al.almacenes ?? []);
    }).catch((e) => toast({ title: "No se pudo cargar", description: String(e?.message ?? e), variant: "destructive" }));
  }, []);

  // El almacenero solo ve su almacén
  const almacenEfectivo = esAlmacenero ? usuario?.almacenId ?? "" : almacenId;

  useEffect(() => {
    if (!productoId) return; // sin producto se muestra la ayuda, no el kardex
    // Recordar la selección en la dirección (para compartir o volver)
    const q = new URLSearchParams({ producto: productoId, ...(almacenEfectivo ? { almacen: almacenEfectivo } : {}) });
    window.history.replaceState(null, "", `/kardex?${q}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- indicador de carga mientras llega el kardex del servidor
    setCargando(true);
    fetch(`/api/v1/kardex?productoId=${encodeURIComponent(productoId)}${almacenEfectivo ? `&almacenId=${encodeURIComponent(almacenEfectivo)}` : ""}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error); setKardex(j); })
      .catch((e) => { toast({ title: "No se pudo cargar el kardex", description: String(e?.message ?? e), variant: "destructive" }); setKardex(null); })
      .finally(() => setCargando(false));
  }, [productoId, almacenEfectivo]);

  const opcionesProducto = useMemo(
    () => productos.map((p) => ({ value: p.id, label: p.nombre, sub: p.sku + (p.activo ? "" : " · inactivo") })),
    [productos],
  );
  const opcionesAlmacen = useMemo(
    () => almacenes.map((a) => ({ value: a.id, label: a.persona?.nombre ?? a.nombre, sub: `${a.esContrata ? "Técnico / contrata" : "Almacén principal"}${a.padre ? ` · ${a.padre.nombre}` : ""} · ${a.obra.nombre}` })),
    [almacenes],
  );

  const columnas: Columna<Fila>[] = [
    { id: "fecha", header: "Fecha", hideable: false, sortValue: (f) => f.fecha, cell: (f) => <span className="whitespace-nowrap tabular-nums">{fechaHora(f.fecha)}</span> },
    {
      id: "ref", header: "Documento", hideable: false, sortValue: (f) => f.referencia ?? "",
      cell: (f) => f.referencia && !f.anterior
        ? <Link href={`/${CLASE_DE_TIPO[f.tipo]}/${f.movimientoId}`} className="font-mono font-semibold text-primary hover:underline">{f.referencia}</Link>
        : <span className="text-muted-foreground">{f.referencia ?? f.documento ?? "—"}{f.anterior && <StatusPill className="ml-1.5" tone="neutral">Sistema anterior</StatusPill>}</span>,
    },
    { id: "op", header: "Operación", sortValue: operacion, cell: operacion },
    { id: "origen", header: "Origen", sortValue: (f) => f.origen ?? "", cell: (f) => f.origen ?? <span className="text-muted-foreground">—</span> },
    { id: "destino", header: "Destino", sortValue: (f) => f.destino ?? "", cell: (f) => f.destino ?? <span className="text-muted-foreground">—</span> },
    { id: "entrada", header: "Entrada", align: "right", sortValue: (f) => f.entrada, cell: (f) => (f.entrada ? <span className="font-semibold tabular-nums text-ok">+{f.entrada}</span> : "") },
    { id: "salida", header: "Salida", align: "right", sortValue: (f) => f.salida, cell: (f) => (f.salida ? <span className="font-semibold tabular-nums text-danger">−{f.salida}</span> : "") },
    { id: "saldo", header: "Saldo", align: "right", hideable: false, cell: (f) => <span className="font-semibold tabular-nums">{f.saldo.toLocaleString("es-PE")}</span> },
    { id: "series", header: "Series", hidden: !kardex?.producto.requiereSerie, cell: (f) => <span className="block max-w-[240px] truncate font-mono text-[11px] text-muted-foreground" title={f.series.join(", ")}>{f.series.join(", ") || "—"}</span> },
    { id: "usuario", header: "Usuario", hidden: true, sortValue: (f) => f.usuario ?? "", cell: (f) => f.usuario ?? "—" },
  ];

  const exportar = () => kardex && descargarCsv(
    `kardex-${kardex.producto.sku}${kardex.almacen ? `-${kardex.almacen.codigo ?? kardex.almacen.nombre}` : ""}.csv`,
    ["Fecha", "Documento", "Operación", "Origen", "Destino", "Entrada", "Salida", "Saldo", "Series", "Usuario"],
    kardex.filas.map((f) => [fechaHora(f.fecha), f.referencia ?? f.documento, operacion(f), f.origen, f.destino, f.entrada || "", f.salida || "", f.saldo, f.series.join(" "), f.usuario]),
  );

  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={History}
          title="Kardex"
          description="Todo lo que entró y salió de un producto, con el saldo después de cada movimiento. Solo cuenta documentos validados."
          actions={kardex && <Button size="sm" variant="outline" onClick={exportar} disabled={!kardex.filas.length}><Download className="h-4 w-4" /> Exportar</Button>}
        />

        <div className="mb-4 grid gap-3 md:grid-cols-2">
          <Field label="Producto">
            <Combo value={productoId} onChange={setProductoId} opciones={opcionesProducto} placeholder="Elige un producto…" ariaLabel="Producto" vacio="No hay productos en el catálogo" />
          </Field>
          <Field label="Almacén" hint={esAlmacenero ? "Solo puedes ver tu almacén" : "Vacío = toda la empresa"}>
            <Combo
              value={almacenEfectivo} onChange={setAlmacenId} opciones={opcionesAlmacen} disabled={esAlmacenero}
              permitirVacio="— Toda la empresa —" placeholder="Toda la empresa" ariaLabel="Almacén"
            />
          </Field>
        </div>

        {!productoId ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-4 py-12 text-center">
            <Package className="h-6 w-6 text-muted-foreground" />
            <p className="text-[13px] text-muted-foreground">Elige un producto para ver sus movimientos.<br />Elige además un almacén para ver, por ejemplo, todo lo que recibió y liquidó un técnico.</p>
          </div>
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <KpiCard label="Stock actual" accent="primary" icon={Package} value={kardex ? kardex.stockActual.toLocaleString("es-PE") : "—"} sub={kardex?.almacen ? kardex.almacen.nombre : "Toda la empresa"} />
              <KpiCard label="Entradas" accent="ok" icon={ArrowDownToLine} value={kardex ? kardex.totales.entradas.toLocaleString("es-PE") : "—"} sub="En los movimientos listados" />
              <KpiCard label="Salidas" accent="danger" icon={ArrowUpFromLine} value={kardex ? kardex.totales.salidas.toLocaleString("es-PE") : "—"} sub="En los movimientos listados" />
            </div>
            {kardex?.truncado && <p className="mb-2 text-[12px] text-warn">Se muestran los últimos 1000 movimientos.</p>}
            {!kardex?.almacen && kardex && (
              <p className={cn("mb-2 text-[12px] text-muted-foreground")}>Vista de toda la empresa: las transferencias entre almacenes aparecen sin entrada ni salida porque el producto no sale de la empresa.</p>
            )}
            <DataTable
              columns={columnas}
              rows={kardex?.filas ?? []}
              loading={cargando}
              getRowId={(f) => f.id}
              emptyMessage="Este producto aún no tiene movimientos validados"
              dense
            />
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
