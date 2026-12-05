"use client";
// Importar UNA recepción desde la guía SUNAT (PDF) o el Excel de stock, al sistema NUEVO (crea la recepción en borrador).
// Antes este botón abría la pantalla del sistema anterior (ahora en /recepciones/importar-anterior), que guardaba en los
// datos antiguos y no aparecía en Recepciones. Todo se revisa contra el catálogo real: el SKU debe existir en
// Maestros → Productos y las series no pueden estar ya en un almacén ni en otra recepción pendiente.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, FileSpreadsheet, FileText, Loader2, Upload } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { KpiCard, PageBody, Panel, StatusPill } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos } from "@/lib/hooks/use-datos";
import type { LineaArchivo, RecepcionArchivo, RevisionRecepcion } from "@/lib/server/importar-recepciones";
import { cn } from "@/lib/utils";

const ETIQUETA: Record<string, string> = {
  ok: "OK", sin_sku: "Sin SKU", sin_cantidad: "Sin cantidad", producto_no_existe: "SKU no registrado", falta_serie: "Faltan series",
  sobran_series: "Series de más", serie_repetida: "Serie repetida", serie_en_almacen: "Serie ya en almacén",
  serie_otro_producto: "Serie de otro producto", serie_en_otro_documento: "Serie en otra recepción",
};
const OPERACIONES = [
  { id: "CONSIGNACION_RECIBIDA", label: "Consignación recibida (material del operador)" },
  { id: "COMPRA", label: "Compra (material propio)" },
  { id: "REGULARIZACION", label: "Regularización" },
] as const;
type Operacion = (typeof OPERACIONES)[number]["id"];

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: "Respuesta no válida del servidor" }));
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j as T;
}

/** Lo que devuelven los lectores de siempre, pasado al formato común */
type MaterialPdf = { sku: string; descripcion: string; unidad: string; cantidad: number; series: string[] };
type ItemStock = { sku: string; producto: string; udm: string; serie: string; disponible: number; almacen: string };
function desdePdf(r: { nGuia: string; fechaTraslado: string; rucRemitente: string; nombreRemitente: string; materiales: MaterialPdf[] }): RecepcionArchivo {
  return {
    origen: "pdf", guia: (r.nGuia ?? "").replace(/\s+/g, ""), fechaTraslado: r.fechaTraslado ?? "", rucRemitente: r.rucRemitente ?? "",
    nombreRemitente: r.nombreRemitente ?? "", almacenTexto: "",
    lineas: (r.materiales ?? []).map((m): LineaArchivo => ({ sku: m.sku ?? "", producto: m.descripcion ?? "", cantidad: Number(m.cantidad) || 0, series: m.series ?? [], unidad: m.unidad })),
  };
}
function desdeExcel(s: { almacen: string; items: ItemStock[] }): RecepcionArchivo {
  return {
    origen: "excel", guia: "", fechaTraslado: "", rucRemitente: "", nombreRemitente: "", almacenTexto: s.almacen ?? "",
    lineas: (s.items ?? []).map((it): LineaArchivo => it.serie
      ? { sku: it.sku ?? "", producto: it.producto ?? "", cantidad: 1, series: [it.serie], unidad: it.udm }
      : { sku: it.sku ?? "", producto: it.producto ?? "", cantidad: Number(it.disponible) || 0, series: [], unidad: it.udm }),
  };
}

export default function ImportarRecepcionPage() {
  const router = useRouter();
  const pdfRef = useRef<HTMLInputElement>(null);
  const excelRef = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<"" | "leyendo" | "revisando" | "creando">("");
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [archivo, setArchivo] = useState<RecepcionArchivo | null>(null);
  const [rev, setRev] = useState<RevisionRecepcion | null>(null);
  const [almacenId, setAlmacenId] = useState("");
  const [socioId, setSocioId] = useState("");
  const [tipoOperacion, setTipoOperacion] = useState<Operacion>("CONSIGNACION_RECIBIDA");
  const [guia, setGuia] = useState("");
  const [soloProblemas, setSoloProblemas] = useState(false);

  const revisar = async (a: RecepcionArchivo) => {
    const r = await postJson<RevisionRecepcion>("/api/v1/documentos/importar-recepcion", { accion: "revisar", archivo: a });
    setRev(r);
    setAlmacenId(r.sugerido.almacenId ?? "");
    setSocioId(r.sugerido.socioId ?? "");
    setTipoOperacion((r.sugerido.tipoOperacion as Operacion) ?? "CONSIGNACION_RECIBIDA");
  };

  const subir = async (e: React.ChangeEvent<HTMLInputElement>, tipo: "pdf" | "excel") => {
    const f = e.target.files?.[0];
    e.target.value = ""; // permite volver a subir el mismo archivo
    if (!f) return;
    setNombreArchivo(f.name); setRev(null); setArchivo(null); setPaso("leyendo");
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch(tipo === "pdf" ? "/api/import-recepcion-pdf" : "/api/import-stock-excel", { method: "POST", body: fd })
        .then((x) => x.json()).catch(() => ({ ok: false, error: "No se pudo leer el archivo" }));
      if (!r.ok) throw new Error(r.error ?? "No se pudo leer el archivo");
      const a = tipo === "pdf" ? desdePdf(r.recepcion) : desdeExcel(r.stock);
      if (!a.lineas.length) throw new Error("El archivo no trae materiales");
      setArchivo(a);
      setGuia(a.guia);
      setPaso("revisando");
      await revisar(a);
    } catch (err) {
      toast({ title: "No se pudo revisar el archivo", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    } finally {
      setPaso("");
    }
  };

  // Si se cambia la guía a mano, se vuelve a comprobar que no esté repetida
  const revisarGuia = async () => {
    if (!archivo || guia === archivo.guia) return;
    const a = { ...archivo, guia };
    setArchivo(a);
    try { await revisar(a); } catch (err) {
      toast({ title: "No se pudo revisar", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    }
  };

  const crear = async () => {
    if (!archivo) return;
    setPaso("creando");
    try {
      const r = await postJson<{ id: string; referencia: string | null; lineas: number; omitidas: number }>("/api/v1/documentos/importar-recepcion", {
        accion: "crear", archivo: { ...archivo, guia }, opciones: { almacenId, socioId: socioId || null, tipoOperacion },
      });
      olvidarDatos("/api/v1/documentos?clase=recepciones");
      toast({ title: `Recepción ${r.referencia ?? ""} creada en borrador`, description: `${r.lineas} línea(s)${r.omitidas ? ` · ${r.omitidas} no se incluyeron` : ""}. Revísala y valídala.` });
      router.push(`/recepciones/${r.id}`);
    } catch (err) {
      toast({ title: "No se pudo crear la recepción", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
      setPaso("");
    }
  };

  const resumen = useMemo(() => {
    const l = rev?.lineas ?? [];
    const ok = l.filter((x) => x.estado === "ok");
    return { ok: ok.length, mal: l.length - ok.length, unidades: ok.reduce((s, x) => s + x.cantidad, 0), series: ok.reduce((s, x) => s + x.series.length, 0) };
  }, [rev]);
  const visibles = (rev?.lineas ?? []).filter((l) => !soloProblemas || l.estado !== "ok");
  const bloqueo = !rev ? "" : rev.almacenes.length === 0 ? "No tienes un almacén que pueda recibir" : !almacenId ? "Elige el almacén que recibe"
    : rev.guiaRepetida ? "Esa guía ya está registrada" : resumen.ok === 0 ? "No hay nada que se pueda recibir" : "";
  const ocupado = paso !== "";

  return (
    <AppShell>
      <PageBody className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/recepciones" className="mb-1 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Recepciones</Link>
            <h1 className="text-[18px] font-bold tracking-tight">Importar recepción</h1>
            <p className="max-w-3xl text-[12px] text-muted-foreground">
              Sube la <b>guía de remisión en PDF</b> (SUNAT) o el <b>Excel de stock</b> (Almacén, SKU, Producto, Serie, Disponible…). Pirwa revisa cada
              línea contra tu catálogo: el SKU debe existir en Maestros → Productos y las series no pueden estar ya en un almacén.
              Lo que no cumple sale en rojo y no se incluye. Se crea <b>una recepción en borrador</b>; el stock entra cuando la validas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input ref={pdfRef} type="file" accept=".pdf" className="hidden" onChange={(e) => void subir(e, "pdf")} />
            <input ref={excelRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => void subir(e, "excel")} />
            <Button type="button" variant="outline" onClick={() => pdfRef.current?.click()} disabled={ocupado}>
              <FileText className="h-4 w-4" /> Guía en PDF
            </Button>
            <Button type="button" onClick={() => excelRef.current?.click()} disabled={ocupado}>
              {paso === "leyendo" || paso === "revisando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {paso === "leyendo" ? "Leyendo…" : paso === "revisando" ? "Revisando…" : "Excel de stock"}
            </Button>
          </div>
        </div>

        {!rev && (
          <Panel>
            <div className="flex flex-col items-center gap-2 py-10 text-center text-[12.5px] text-muted-foreground">
              {ocupado ? <Loader2 className="h-8 w-8 animate-spin opacity-60" /> : <FileSpreadsheet className="h-8 w-8 opacity-60" />}
              <p>{ocupado ? "Leyendo y revisando el archivo…" : "Sube la guía en PDF o el Excel para ver qué se puede recibir."}</p>
              {!ocupado && <p className="max-w-lg text-[11.5px]">Si un SKU no está registrado, créalo primero en Maestros → Productos y vuelve a subir el archivo.</p>}
            </div>
          </Panel>
        )}

        {rev && archivo && (
          <>
            <p className="mb-2 text-[12px] text-muted-foreground">{nombreArchivo} · {rev.lineas.length} producto(s)</p>
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard label="Líneas OK" value={resumen.ok} sub={`de ${rev.lineas.length}`} />
              <KpiCard label="Líneas que no van" value={resumen.mal} sub="SKU no registrado, series…" />
              <KpiCard label="Unidades" value={resumen.unidades} sub="que entrarán al validar" />
              <KpiCard label="Equipos con serie" value={resumen.series} sub="series nuevas" />
            </div>

            <Panel className="mb-4" title="Datos de la recepción">
              <div className="grid gap-3 text-[12.5px] sm:grid-cols-2 lg:grid-cols-4">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Almacén que recibe</span>
                  <select value={almacenId} onChange={(e) => setAlmacenId(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2" disabled={ocupado}>
                    <option value="">Elegir…</option>
                    {rev.almacenes.map((a) => <option key={a.id} value={a.id}>{a.codigo ? `${a.codigo} · ` : ""}{a.nombre}</option>)}
                  </select>
                  {archivo.almacenTexto && <span className="text-[11px] text-muted-foreground">El Excel dice: {archivo.almacenTexto}</span>}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Tipo</span>
                  <select value={tipoOperacion} onChange={(e) => setTipoOperacion(e.target.value as Operacion)} className="h-9 rounded-md border border-input bg-background px-2" disabled={ocupado}>
                    {OPERACIONES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Remitente</span>
                  <select value={socioId} onChange={(e) => setSocioId(e.target.value)} className="h-9 rounded-md border border-input bg-background px-2" disabled={ocupado}>
                    <option value="">Sin remitente</option>
                    {rev.socios.map((s) => <option key={s.id} value={s.id}>{s.nombre}{s.ruc ? ` · ${s.ruc}` : ""}</option>)}
                  </select>
                  {archivo.rucRemitente && <span className="text-[11px] text-muted-foreground">La guía dice RUC {archivo.rucRemitente}</span>}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Guía de remisión</span>
                  <input value={guia} onChange={(e) => setGuia(e.target.value.toUpperCase())} onBlur={() => void revisarGuia()} placeholder="T001-000123 (opcional)"
                    className={cn("h-9 rounded-md border bg-background px-2 font-mono", rev.guiaRepetida ? "border-danger" : "border-input")} disabled={ocupado} />
                  {rev.guiaRepetida
                    ? <span className="text-[11px] text-danger">Ya está en la recepción <Link className="underline" href={`/recepciones/${rev.guiaRepetida.id}`}>{rev.guiaRepetida.referencia}</Link></span>
                    : <span className="text-[11px] text-muted-foreground">{rev.fechaTraslado ? `Traslado: ${rev.fechaTraslado.split("-").reverse().join("/")}` : "Si la dejas vacía, la completas antes de validar."}</span>}
                </label>
              </div>
            </Panel>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[12.5px]">
                <input type="checkbox" checked={soloProblemas} onChange={(e) => setSoloProblemas(e.target.checked)} /> Ver solo las líneas con problemas
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {bloqueo && <span className="flex items-center gap-1 text-[12px] text-muted-foreground"><AlertCircle className="h-3.5 w-3.5" /> {bloqueo}</span>}
                <Button type="button" onClick={() => void crear()} disabled={ocupado || !!bloqueo}>
                  {paso === "creando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Crear recepción en borrador ({resumen.ok} línea{resumen.ok === 1 ? "" : "s"})
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 font-semibold">Estado</th>
                    <th className="px-3 py-2 font-semibold">SKU</th>
                    <th className="px-3 py-2 font-semibold">Producto</th>
                    <th className="px-3 py-2 text-right font-semibold">Cant.</th>
                    <th className="px-3 py-2 font-semibold">Series / detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((l, i) => {
                    const ok = l.estado === "ok";
                    return (
                      <tr key={`${l.sku}-${i}`} className={cn("border-b border-border align-top last:border-0", !ok && "bg-danger/5")}>
                        <td className="whitespace-nowrap px-3 py-2">{ok ? <StatusPill tone="ok">OK</StatusPill> : <StatusPill tone="danger">{ETIQUETA[l.estado] ?? l.estado}</StatusPill>}</td>
                        <td className="px-3 py-2 font-mono text-[11.5px]">{l.sku || "—"}</td>
                        <td className="px-3 py-2">{l.producto}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.cantidad}</td>
                        <td className="px-3 py-2">
                          {l.series.length > 0 && (
                            <span className="flex flex-wrap gap-1">
                              {l.series.slice(0, 12).map((s) => (
                                <code key={s} className={cn("rounded border px-1.5 py-0.5 text-[11px]", l.seriesMal.includes(s) ? "border-danger/50 text-danger line-through" : "border-border")}>{s}</code>
                              ))}
                              {l.series.length > 12 && <span className="text-[11px] text-muted-foreground">+{l.series.length - 12}</span>}
                            </span>
                          )}
                          {l.detalle && <p className={cn("mt-1 text-[11.5px]", ok ? "text-muted-foreground" : "text-danger")}>{l.detalle}{!ok && " · no se incluye"}</p>}
                        </td>
                      </tr>
                    );
                  })}
                  {visibles.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">Ninguna línea con problemas.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
