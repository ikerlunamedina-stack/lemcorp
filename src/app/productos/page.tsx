"use client";
// Catálogo de productos (sistema nuevo): lista con stock total, alta, edición, activar/desactivar,
// importación masiva desde Excel (pegar o subir .xlsx/.csv) y exportación a CSV.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileUp, History, Loader2, Package, Pencil, Plus, Power, Upload } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, Field, PageBody, PageHeader, StatusPill, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { descargarCsv } from "@/lib/documentos-meta";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

interface Producto {
  id: string; sku: string; nombre: string; udm: string | null; categoria: string | null; precio: number | null;
  requiereSerie: boolean; propiedad: "PROPIO" | "CONSIGNADO"; stockMin: number | null; activo: boolean; stockTotal: number; almacenesConStock: number;
}
interface FilaImp { n: number; sku: string; nombre: string; udm?: string; categoria?: string; precio?: number; requiereSerie?: boolean; propiedad?: "PROPIO" | "CONSIGNADO"; stockMin?: number; error?: string; nuevo?: boolean }
interface ResultadoImp { creados: number; actualizados: number; errores: { fila: number; sku: string; error: string }[] }

const vacio = { sku: "", nombre: "", udm: "UND", categoria: "", precio: "", requiereSerie: false, propiedad: "CONSIGNADO" as "PROPIO" | "CONSIGNADO", stockMin: "" };
const CABECERAS = ["SKU", "Nombre", "UdM", "Categoría", "Precio", "Requiere serie (SI/NO)", "Stock mínimo", "Propiedad (PROPIO/CONSIGNADO)"];
/** "P", "PROPIO" → PROPIO · "C", "CONSIGNADO" → CONSIGNADO · otro → sin cambio */
const propiedadDe = (s: string): "PROPIO" | "CONSIGNADO" | undefined => {
  const t = s.trim().toUpperCase();
  return t.startsWith("P") ? "PROPIO" : t.startsWith("C") ? "CONSIGNADO" : undefined;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisar = (e: unknown) => toast({ title: "No se pudo guardar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
const numOVacio = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
const esSi = (s: string) => ["SI", "SÍ", "S", "X", "1", "TRUE", "VERDADERO", "YES"].includes(s.trim().toUpperCase());

/** Filas pegadas de Excel (tabulador) o CSV (; o ,). Omite la cabecera si la primera celda dice "SKU" o "Código". */
function parsearTexto(texto: string): string[][] {
  const lineas = texto.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (!lineas.length) return [];
  const sep = lineas[0].includes("\t") ? "\t" : lineas[0].includes(";") ? ";" : ",";
  return lineas.map((l) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1")));
}
function sinCabecera(filas: string[][]) {
  const c = normalizarNombre(filas[0]?.[0] ?? "");
  return c === "SKU" || c.startsWith("CODIGO") ? filas.slice(1) : filas;
}

export default function ProductosPage() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const [productos, setProductos] = useState<Producto[] | null>(null);
  const [filtro, setFiltro] = useState<"ACTIVOS" | "SERIE" | "SIN_STOCK" | "INACTIVOS" | "TODOS">("ACTIVOS");
  const [editando, setEditando] = useState<Producto | "nuevo" | null>(null);
  const [form, setForm] = useState(vacio);
  const [guardando, setGuardando] = useState(false);
  const [importando, setImportando] = useState(false);

  const cargar = useCallback(async () => {
    try { setProductos((await api<{ productos: Producto[] }>("/api/v1/productos?conStock=1")).productos); } catch (e) { avisar(e); setProductos([]); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  // ?importar=1 (desde Primeros pasos): abre la importación al entrar y limpia la dirección
  useEffect(() => {
    if (!puedeEditar || !new URLSearchParams(window.location.search).has("importar")) return;
    const t = setTimeout(() => { setImportando(true); window.history.replaceState(null, "", window.location.pathname); }, 0);
    return () => clearTimeout(t);
  }, [puedeEditar]);

  const abrir = (p: Producto | "nuevo") => {
    setEditando(p);
    setForm(p === "nuevo" ? vacio : {
      sku: p.sku, nombre: p.nombre, udm: p.udm ?? "", categoria: p.categoria ?? "", precio: p.precio?.toString() ?? "",
      requiereSerie: p.requiereSerie, propiedad: p.propiedad, stockMin: p.stockMin?.toString() ?? "",
    });
  };
  const skuDup = useMemo(() => {
    const s = form.sku.trim().toUpperCase();
    return editando === "nuevo" && !!s && (productos ?? []).some((p) => p.sku === s);
  }, [form.sku, productos, editando]);
  const precio = numOVacio(form.precio), stockMin = numOVacio(form.stockMin);
  const numerosOk = (precio === null || (Number.isFinite(precio) && precio >= 0)) && (stockMin === null || (Number.isInteger(stockMin) && stockMin >= 0));

  const guardar = async () => {
    setGuardando(true);
    try {
      const cuerpo = {
        nombre: form.nombre, udm: form.udm || null, categoria: form.categoria || null,
        precio, requiereSerie: form.requiereSerie, propiedad: form.propiedad, stockMin,
      };
      if (editando === "nuevo") {
        await api("/api/v1/productos", {
          method: "POST",
          body: JSON.stringify({ ...cuerpo, sku: form.sku, udm: form.udm || undefined, categoria: form.categoria || undefined, precio: precio ?? undefined, stockMin: stockMin ?? undefined }),
        });
      } else if (editando) {
        await api("/api/v1/productos", { method: "PATCH", body: JSON.stringify({ id: editando.id, ...cuerpo }) });
      }
      toast({ title: editando === "nuevo" ? "Producto creado" : "Producto actualizado" });
      setEditando(null);
      await cargar();
    } catch (e) { avisar(e); } finally { setGuardando(false); }
  };

  const cambiarActivo = async (p: Producto) => {
    try {
      await api("/api/v1/productos", { method: "PATCH", body: JSON.stringify({ id: p.id, activo: !p.activo }) });
      toast({ title: p.activo ? `«${p.nombre}» desactivado` : `«${p.nombre}» activado`, description: p.activo ? "Ya no se ofrecerá en documentos nuevos." : undefined });
      await cargar();
    } catch (e) { avisar(e); }
  };

  const lista = productos ?? [];
  const cuenta = {
    ACTIVOS: lista.filter((p) => p.activo).length,
    SERIE: lista.filter((p) => p.activo && p.requiereSerie).length,
    SIN_STOCK: lista.filter((p) => p.activo && p.stockTotal === 0).length,
    INACTIVOS: lista.filter((p) => !p.activo).length,
    TODOS: lista.length,
  };
  const filas = lista.filter((p) =>
    filtro === "TODOS" ? true
      : filtro === "INACTIVOS" ? !p.activo
      : filtro === "SERIE" ? p.activo && p.requiereSerie
      : filtro === "SIN_STOCK" ? p.activo && p.stockTotal === 0
      : p.activo);

  const columnas: Columna<Producto>[] = [
    { id: "sku", header: "SKU", hideable: false, sortValue: (p) => p.sku, cell: (p) => <span className="font-mono text-[12px] font-semibold">{p.sku}</span> },
    { id: "nombre", header: "Producto", hideable: false, sortValue: (p) => p.nombre, cell: (p) => <span className={cn("font-medium", !p.activo && "text-muted-foreground line-through")}>{p.nombre}</span> },
    { id: "cat", header: "Categoría", sortValue: (p) => p.categoria ?? "", cell: (p) => p.categoria ?? <span className="text-muted-foreground">—</span> },
    { id: "udm", header: "UdM", sortValue: (p) => p.udm ?? "", cell: (p) => p.udm ?? "—" },
    {
      id: "prop", header: "Propiedad", sortValue: (p) => p.propiedad,
      cell: (p) => <span className={cn("text-[12px]", p.propiedad === "PROPIO" ? "font-medium" : "text-muted-foreground")}>{p.propiedad === "PROPIO" ? "Propio" : "Consignado"}</span>,
    },
    { id: "serie", header: "Control", sortValue: (p) => (p.requiereSerie ? 0 : 1), cell: (p) => (p.requiereSerie ? <StatusPill tone="violet">Con serie</StatusPill> : <StatusPill tone="neutral">Por cantidad</StatusPill>) },
    {
      id: "stock", header: "Stock total", align: "right", sortValue: (p) => p.stockTotal,
      cell: (p) => (
        <span className={cn("tabular-nums font-semibold", p.stockMin != null && p.stockTotal <= p.stockMin && "text-danger")} title={`En ${p.almacenesConStock} almacén(es)`}>
          {p.stockTotal.toLocaleString("es-PE")}
        </span>
      ),
    },
    { id: "min", header: "Stock mín.", align: "right", hidden: true, sortValue: (p) => p.stockMin ?? -1, cell: (p) => p.stockMin ?? "—" },
    { id: "precio", header: "Precio", align: "right", hidden: true, sortValue: (p) => p.precio ?? -1, cell: (p) => (p.precio != null ? p.precio.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—") },
    { id: "estado", header: "Estado", sortValue: (p) => (p.activo ? 0 : 1), cell: (p) => (p.activo ? <StatusPill tone="ok" dot>Activo</StatusPill> : <StatusPill tone="neutral">Inactivo</StatusPill>) },
    {
      id: "acc", header: "", hideable: false, align: "right",
      cell: (p) => (
        <div className="flex justify-end gap-1">
          <Button asChild size="sm" variant="ghost" className="h-7 px-2" aria-label={`Kardex de ${p.nombre}`} title="Kardex (movimientos)">
            <Link href={`/kardex?producto=${p.id}`}><History className="h-3.5 w-3.5" /></Link>
          </Button>
          {puedeEditar && (
            <>
              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => abrir(p)} aria-label={`Editar ${p.nombre}`} title="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => cambiarActivo(p)} aria-label={p.activo ? `Desactivar ${p.nombre}` : `Activar ${p.nombre}`} title={p.activo ? "Desactivar" : "Activar"}>
                <Power className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  const exportar = () => descargarCsv(
    `productos-${new Date().toISOString().slice(0, 10)}.csv`,
    [...CABECERAS, "Stock total", "Estado"],
    filas.map((p) => [p.sku, p.nombre, p.udm, p.categoria, p.precio, p.requiereSerie ? "SI" : "NO", p.stockMin, p.propiedad, p.stockTotal, p.activo ? "Activo" : "Inactivo"]),
  );

  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={Package}
          title="Productos"
          description="Catálogo de materiales y equipos. Es la lista de la que se eligen los productos en recepciones, transferencias y liquidaciones."
          actions={
            <>
              <Button size="sm" variant="outline" onClick={exportar} disabled={!filas.length}><Download className="h-4 w-4" /> Exportar</Button>
              {puedeEditar && <Button size="sm" variant="outline" onClick={() => setImportando(true)}><Upload className="h-4 w-4" /> Importar Excel</Button>}
              {puedeEditar && <Button size="sm" onClick={() => abrir("nuevo")}><Plus className="h-4 w-4" /> Nuevo producto</Button>}
            </>
          }
        />
        <div className="mb-3 flex flex-wrap gap-1.5">
          {([
            ["ACTIVOS", "Activos"], ["SERIE", "Con serie"], ["SIN_STOCK", "Sin stock"], ["INACTIVOS", "Inactivos"], ["TODOS", "Todos"],
          ] as const).map(([f, label]) => (
            <button
              key={f}
              type="button"
              onClick={() => setFiltro(f)}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium",
                filtro === f ? "border-primary/40 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent")}
            >
              {label}
              <span className="rounded bg-muted px-1 text-[11px] tabular-nums">{cuenta[f]}</span>
            </button>
          ))}
        </div>
        <DataTable
          columns={columnas}
          rows={filas}
          loading={productos === null}
          getRowId={(p) => p.id}
          defaultSort={{ id: "nombre", dir: "asc" }}
          search={{ placeholder: "Buscar SKU, nombre o categoría…", match: (p, q) => [p.sku, p.nombre, p.categoria].some((v) => v?.toLowerCase().includes(q)) }}
          emptyMessage={lista.length ? "Ningún producto con este filtro" : "Aún no hay productos. Créalos uno a uno o impórtalos desde Excel."}
          dense
        />
      </PageBody>

      {/* Alta / edición */}
      <Dialog open={!!editando} onOpenChange={(o) => { if (!o) setEditando(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-[15px]">{editando === "nuevo" ? "Nuevo producto" : "Editar producto"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <Field label="SKU / código *" className="col-span-2" hint={editando !== "nuevo" ? "El SKU no se puede cambiar" : undefined}>
                <Input
                  value={form.sku} disabled={editando !== "nuevo"} autoFocus={editando === "nuevo"}
                  onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} placeholder="Ej: RJ45-CAT6" className="h-9 font-mono"
                />
              </Field>
              <Field label="UdM"><Input value={form.udm} onChange={(e) => setForm({ ...form, udm: e.target.value.toUpperCase() })} placeholder="UND, M, ROLLO" className="h-9" /></Field>
            </div>
            {skuDup && <p className="text-[12px] text-warn">Ya existe un producto con ese SKU.</p>}
            <Field label="Nombre *"><Input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: Conector RJ45 Cat 6" className="h-9" autoFocus={editando !== "nuevo"} /></Field>
            <Field label="Categoría"><Input value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} placeholder="Ej: Conectores, Equipos, Cables" className="h-9" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Precio unitario"><Input value={form.precio} onChange={(e) => setForm({ ...form, precio: e.target.value })} inputMode="decimal" placeholder="Opcional" className="h-9" /></Field>
              <Field label="Stock mínimo" hint="Avisa cuando queda poco"><Input value={form.stockMin} onChange={(e) => setForm({ ...form, stockMin: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="Opcional" className="h-9" /></Field>
            </div>
            <Field label="Propiedad" hint="Consignado = es del operador (p. ej. Claro). Propio = lo compró la empresa.">
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Propiedad">
                {(["CONSIGNADO", "PROPIO"] as const).map((v) => (
                  <button
                    key={v} type="button" role="radio" aria-checked={form.propiedad === v} onClick={() => setForm({ ...form, propiedad: v })}
                    className={cn("h-9 rounded-md border text-[13px] font-medium transition-colors", form.propiedad === v ? "border-foreground/40 bg-accent text-foreground" : "border-border text-muted-foreground hover:bg-accent/60")}
                  >
                    {v === "CONSIGNADO" ? "Consignado" : "Propio"}
                  </button>
                ))}
              </div>
            </Field>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--primary)]" checked={form.requiereSerie} onChange={(e) => setForm({ ...form, requiereSerie: e.target.checked })} />
              <span>
                <span className="block text-[13px] font-medium">Requiere serie</span>
                <span className="block text-[11.5px] text-muted-foreground">Para equipos (módems, decos, ONT): cada unidad se controla por su número de serie.</span>
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button size="sm" disabled={!form.nombre.trim() || !form.sku.trim() || skuDup || !numerosOk || guardando} onClick={guardar}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {importando && <DialogoImportar productos={lista} onCerrar={() => setImportando(false)} onListo={cargar} />}
    </AppShell>
  );
}

function DialogoImportar({ productos, onCerrar, onListo }: { productos: Producto[]; onCerrar: () => void; onListo: () => Promise<void> }) {
  const [celdas, setCeldas] = useState<string[][]>([]);
  const [texto, setTexto] = useState("");
  const [archivo, setArchivo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoImp | null>(null);
  const skus = useMemo(() => new Set(productos.map((p) => p.sku)), [productos]);

  const leerArchivo = async (f: File) => {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const hoja = wb.Sheets[wb.SheetNames[0]];
      const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: false, blankrows: false })
        .map((r) => (r as unknown[]).map((c) => String(c ?? "").trim()))
        .filter((r) => r.some(Boolean));
      setCeldas(sinCabecera(filas));
      setArchivo(f.name);
      setTexto("");
    } catch (e) {
      toast({ title: "No se pudo leer el archivo", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const filas = useMemo<FilaImp[]>(() => {
    const fuente = archivo ? celdas : sinCabecera(parsearTexto(texto));
    const vistos = new Set<string>();
    return fuente.map((c, i) => {
      const f: FilaImp = { n: i + 1, sku: (c[0] ?? "").trim().toUpperCase(), nombre: (c[1] ?? "").trim() };
      if (c[2]) f.udm = c[2].toUpperCase();
      if (c[3]) f.categoria = c[3];
      if (c[4]) f.precio = Number(c[4].replace(",", "."));
      if (c[5]) f.requiereSerie = esSi(c[5]);
      if (c[6]) f.stockMin = Number(c[6]);
      if (c[7]) f.propiedad = propiedadDe(c[7]);
      f.nuevo = !skus.has(f.sku);
      if (!f.sku) f.error = "Falta el SKU";
      else if (vistos.has(f.sku)) f.error = "SKU repetido";
      else if (f.nuevo && !f.nombre) f.error = "Falta el nombre";
      else if (f.precio !== undefined && !(f.precio >= 0)) f.error = "Precio no válido";
      else if (f.stockMin !== undefined && !(Number.isInteger(f.stockMin) && f.stockMin >= 0)) f.error = "Stock mínimo no válido";
      vistos.add(f.sku);
      return f;
    });
  }, [archivo, celdas, texto, skus]);
  const validas = filas.filter((f) => !f.error);
  const nuevos = validas.filter((f) => f.nuevo).length;

  const importar = async () => {
    setEnviando(true);
    try {
      const r = await api<ResultadoImp>("/api/v1/productos/importar", {
        method: "POST",
        body: JSON.stringify({ filas: validas.map(({ n: _n, error: _e, nuevo: _nu, ...f }) => f) }),
      });
      setResultado(r);
      await onListo();
    } catch (e) { avisar(e); } finally { setEnviando(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Importar productos desde Excel</DialogTitle>
          <DialogDescription className="text-[12.5px]">
            Columnas en este orden: <b>SKU · Nombre · UdM · Categoría · Precio · Requiere serie (SI/NO) · Stock mínimo</b>.
            Si el SKU ya existe se actualiza; si no, se crea. No se borra nada.
          </DialogDescription>
        </DialogHeader>

        {resultado ? (
          <div className="space-y-3">
            <p className="text-[14px]"><b>{resultado.creados}</b> producto(s) creados y <b>{resultado.actualizados}</b> actualizados.</p>
            {resultado.errores.length > 0 && (
              <div className="max-h-56 overflow-auto rounded-md border border-danger/30 bg-danger/5 p-2 text-[12px]">
                {resultado.errores.map((e) => <p key={e.fila}>Fila {e.fila} ({e.sku || "sin SKU"}): {e.error}</p>)}
              </div>
            )}
            <DialogFooter><Button size="sm" onClick={onCerrar}>Listo</Button></DialogFooter>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border px-3 text-[12.5px] font-medium hover:bg-accent">
                <FileUp className="h-4 w-4" /> Subir archivo (.xlsx o .csv)
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void leerArchivo(f); e.target.value = ""; }} />
              </label>
              <Button size="sm" variant="ghost" onClick={() => descargarCsv("plantilla-productos.csv", CABECERAS, [["RJ45-CAT6", "Conector RJ45 Cat 6", "UND", "Conectores", "0.50", "NO", "100", "PROPIO"], ["ONT-HG8145", "ONT Huawei HG8145", "UND", "Equipos", "", "SI", "10", "CONSIGNADO"]])}>
                <Download className="h-4 w-4" /> Descargar plantilla
              </Button>
              {archivo && <span className="text-[12px] text-muted-foreground">{archivo} · <button type="button" className="underline" onClick={() => { setArchivo(null); setCeldas([]); }}>quitar</button></span>}
            </div>
            {!archivo && (
              <Textarea
                value={texto} onChange={(e) => setTexto(e.target.value)} rows={5}
                placeholder="…o copia las filas en Excel y pégalas aquí"
                className="font-mono text-[12px]"
              />
            )}
            {filas.length > 0 && (
              <>
                <div className="max-h-64 overflow-auto rounded-md border border-border">
                  <table className="w-full text-[12px]">
                    <thead className="sticky top-0 bg-card">
                      <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                        <th className="px-2 py-1.5">#</th><th className="px-2 py-1.5">SKU</th><th className="px-2 py-1.5">Nombre</th>
                        <th className="px-2 py-1.5">UdM</th><th className="px-2 py-1.5">Serie</th><th className="px-2 py-1.5">Resultado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filas.slice(0, 300).map((f) => (
                        <tr key={f.n} className="border-b border-border last:border-0">
                          <td className="px-2 py-1 text-muted-foreground">{f.n}</td>
                          <td className="px-2 py-1 font-mono">{f.sku}</td>
                          <td className="px-2 py-1">{f.nombre}</td>
                          <td className="px-2 py-1">{f.udm ?? ""}</td>
                          <td className="px-2 py-1">{f.requiereSerie === undefined ? "" : f.requiereSerie ? "SI" : "NO"}</td>
                          <td className="px-2 py-1">
                            {f.error ? <StatusPill tone="danger">{f.error}</StatusPill> : f.nuevo ? <StatusPill tone="ok">Nuevo</StatusPill> : <StatusPill tone="info">Actualiza</StatusPill>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[12px] text-muted-foreground">
                  {filas.length} fila(s): {nuevos} nuevos, {validas.length - nuevos} se actualizan{filas.length - validas.length > 0 && `, ${filas.length - validas.length} con error (no se importan)`}.
                  {filas.length > 1000 && <span className="text-danger"> Máximo 1000 filas por importación.</span>}
                </p>
              </>
            )}
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={!validas.length || validas.length > 1000 || enviando} onClick={importar}>
                {enviando && <Loader2 className="h-4 w-4 animate-spin" />} Importar {validas.length || ""}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
