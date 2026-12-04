"use client";
// Importar transferencias desde el Excel de operaciones (una fila por línea; se agrupan por Nº Operación).
// Todo se revisa contra el stock REAL: el almacén de origen debe tener el producto disponible y cada serie debe estar
// en ese almacén. Lo que no cumple sale en rojo y NO se incluye. Se crean transferencias en borrador (el stock se mueve al validar).
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Boxes, PackagePlus, UserPlus, Warehouse, ArrowRight, CheckCircle2, ChevronDown, ChevronRight, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { KpiCard, PageBody, Panel, StatusPill } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos } from "@/lib/hooks/use-datos";
import type { Faltantes, OperacionExcel, OperacionRevisada } from "@/lib/server/importar-transferencias";
import { useAuth } from "@/components/lem/auth-provider";
import { cn } from "@/lib/utils";

const ETIQUETA: Record<string, string> = {
  ok: "OK", sin_sku: "Sin SKU", sin_cantidad: "Sin cantidad", producto_no_existe: "Producto no existe", sin_stock: "Sin stock",
  falta_serie: "Falta serie", sobran_series: "Series de más", serie_no_existe: "Serie no registrada", serie_otro_almacen: "Serie no está en origen",
  serie_no_disponible: "Serie no disponible", serie_reservada: "Serie en otro documento", serie_repetida: "Serie repetida",
};
const OPERACION: Record<string, string> = {
  CONSIGNACION_ENTREGADA: "Consignación entregada", DEVOLUCION_CONTRATA: "Devolución de contrata", ENTRE_ALMACENES: "Entre almacenes", ENTRE_CONTRATAS: "Entre contratas",
};

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: "Respuesta no válida del servidor" }));
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j as T;
}

export default function ImportarTransferenciasPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<"" | "leyendo" | "revisando" | "creando">("");
  const [archivo, setArchivo] = useState("");
  const [excel, setExcel] = useState<OperacionExcel[]>([]);
  const [revision, setRevision] = useState<OperacionRevisada[] | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ creados: { nOperacion: string; id: string; referencia: string | null; lineas: number }[]; fallidos: { nOperacion: string; error: string }[] } | null>(null);
  const [soloProblemas, setSoloProblemas] = useState(false);
  const [faltantes, setFaltantes] = useState<Faltantes | null>(null);
  const [verFaltantes, setVerFaltantes] = useState(false);
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === "ADMIN";

  const revisar = async (ops: OperacionExcel[]) => {
    const rev = await postJson<{ operaciones: OperacionRevisada[]; faltantes: Faltantes }>("/api/v1/documentos/importar", { accion: "revisar", operaciones: ops });
    setRevision(rev.operaciones);
    setFaltantes(rev.faltantes);
    setAbierta(rev.operaciones.find((o) => o.error || o.lineas.some((l) => l.estado !== "ok"))?.nOperacion ?? null);
  };

  const crearFaltantes = async () => {
    setPaso("creando");
    try {
      const r = await postJson<{ creados: { almacenes: number; tecnicos: number; productos: number }; errores: string[] }>("/api/v1/documentos/importar", { accion: "faltantes", operaciones: excel });
      const { almacenes, tecnicos, productos } = r.creados;
      toast({
        title: `Creados: ${almacenes} almacén(es), ${tecnicos} técnico(s), ${productos} producto(s)`,
        description: r.errores.length ? `${r.errores.length} no se pudieron crear: ${r.errores.slice(0, 3).join(" · ")}` : "Ya se volvió a revisar el Excel.",
        variant: r.errores.length ? "destructive" : undefined,
      });
      setPaso("revisando");
      await revisar(excel);
    } catch (err) {
      toast({ title: "No se pudo crear", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    } finally {
      setPaso("");
    }
  };

  const subir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    setArchivo(f.name); setRevision(null); setResultado(null); setPaso("leyendo");
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await fetch("/api/import-operaciones", { method: "POST", body: fd }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error ?? "No se pudo leer el Excel");
      const ops = (r.operaciones as OperacionExcel[]).filter((o) => o.nOperacion || o.items.length);
      if (!ops.length) throw new Error("El Excel no tiene operaciones");
      setExcel(ops);
      setPaso("revisando");
      await revisar(ops);
    } catch (err) {
      toast({ title: "No se pudo revisar el Excel", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    } finally {
      setPaso("");
    }
  };

  const crear = async () => {
    setPaso("creando");
    try {
      const r = await postJson<NonNullable<typeof resultado>>("/api/v1/documentos/importar", { accion: "crear", operaciones: excel });
      setResultado(r);
      olvidarDatos("/api/v1/documentos?clase=transferencias");
      toast({ title: `${r.creados.length} transferencia(s) creadas en borrador`, description: r.fallidos.length ? `${r.fallidos.length} no se crearon.` : undefined });
    } catch (err) {
      toast({ title: "No se pudieron crear", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
    } finally {
      setPaso("");
    }
  };

  const resumen = useMemo(() => {
    const ops = revision ?? [];
    const lineas = ops.flatMap((o) => o.lineas);
    return {
      crear: ops.filter((o) => !o.error).length,
      omitidas: ops.filter((o) => o.error).length,
      lineasOk: ops.filter((o) => !o.error).reduce((s, o) => s + o.lineasOk, 0),
      lineasMal: ops.filter((o) => !o.error).reduce((s, o) => s + o.lineas.length - o.lineasOk, 0) + ops.filter((o) => o.error).reduce((s, o) => s + o.lineas.length, 0),
      total: lineas.length,
    };
  }, [revision]);
  const visibles = (revision ?? []).filter((o) => !soloProblemas || o.error || o.lineasOk < o.lineas.length);

  return (
    <AppShell>
      <PageBody className="mx-auto max-w-6xl">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/transferencias" className="mb-1 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Transferencias</Link>
            <h1 className="text-[18px] font-bold tracking-tight">Importar transferencias desde Excel</h1>
            <p className="max-w-3xl text-[12px] text-muted-foreground">
              Sube el Excel de operaciones (Nº Operación, Almacén Origen, Almacén Destino, SKU, Cantidad, Serie…). Pirwa revisa cada línea
              contra tu stock real: <b>solo pasa lo que de verdad tienes disponible en el almacén de origen</b>, con series que estén en ese almacén.
              Lo demás sale en rojo y no se incluye. Las transferencias se crean en <b>borrador</b>.
            </p>
          </div>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => void subir(e)} />
          <Button type="button" onClick={() => fileRef.current?.click()} disabled={paso !== ""}>
            {paso === "leyendo" || paso === "revisando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {paso === "leyendo" ? "Leyendo Excel…" : paso === "revisando" ? "Revisando tu stock…" : revision ? "Subir otro Excel" : "Subir Excel"}
          </Button>
        </div>

        {!revision && paso === "" && (
          <Panel>
            <div className="flex flex-col items-center gap-2 py-10 text-center text-[12.5px] text-muted-foreground">
              <FileSpreadsheet className="h-8 w-8 opacity-60" />
              <p>Sube el Excel para ver qué se puede transferir.</p>
              <p className="max-w-lg text-[11.5px]">El destino se busca por código o nombre del almacén y, si es un técnico, también por su DNI (columna RUC/DNI Destino) o su nombre.</p>
            </div>
          </Panel>
        )}

        {revision && (
          <>
            <p className="mb-2 text-[12px] text-muted-foreground">{archivo} · {revision.length} operación(es)</p>
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard label="Se crearán" value={resumen.crear} sub="transferencias en borrador" />
              <KpiCard label="No se crearán" value={resumen.omitidas} sub="operaciones con problema" />
              <KpiCard label="Líneas OK" value={resumen.lineasOk} sub={`de ${resumen.total}`} />
              <KpiCard label="Líneas que no van" value={resumen.lineasMal} sub="sin stock, serie fuera, etc." />
            </div>

            {faltantes && !resultado && (faltantes.almacenes.length + faltantes.tecnicos.length + faltantes.productos.length) > 0 && (
              <Panel className="mb-4 border-warn/40" title={<><AlertCircle className="h-3.5 w-3.5 text-warn" /> El Excel tiene cosas que aún no existen en Pirwa</>}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="text-[12.5px]">
                    <ul className="flex flex-wrap gap-x-4 gap-y-1">
                      {faltantes.almacenes.length > 0 && <li className="flex items-center gap-1.5"><Warehouse className="h-4 w-4 text-muted-foreground" /> <b>{faltantes.almacenes.length}</b> almacén(es) de zona</li>}
                      {faltantes.tecnicos.length > 0 && <li className="flex items-center gap-1.5"><UserPlus className="h-4 w-4 text-muted-foreground" /> <b>{faltantes.tecnicos.length}</b> técnico(s) con su almacén</li>}
                      {faltantes.productos.length > 0 && <li className="flex items-center gap-1.5"><PackagePlus className="h-4 w-4 text-muted-foreground" /> <b>{faltantes.productos.length}</b> producto(s)</li>}
                    </ul>
                    <p className="mt-1.5 max-w-2xl text-[12px] text-muted-foreground">
                      {esAdmin
                        ? "Se crean con los datos del Excel (nombre, DNI, código del almacén, SKU, unidad y precio). No se crea stock ni series: el material entra siempre por una recepción."
                        : "Solo el administrador puede crearlos. Pídele que suba este mismo Excel y pulse «Crear lo que falta»."}
                    </p>
                    <button type="button" className="mt-1 text-[12px] text-primary underline" onClick={() => setVerFaltantes((v) => !v)}>{verFaltantes ? "Ocultar detalle" : "Ver qué se va a crear"}</button>
                  </div>
                  {esAdmin && (
                    <Button type="button" onClick={() => void crearFaltantes()} disabled={paso !== ""}>
                      {paso === "creando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Boxes className="h-4 w-4" />}
                      Crear lo que falta ({faltantes.almacenes.length + faltantes.tecnicos.length + faltantes.productos.length})
                    </Button>
                  )}
                </div>
                {verFaltantes && (
                  <div className="mt-3 grid gap-3 text-[12px] lg:grid-cols-3">
                    {faltantes.almacenes.length > 0 && (
                      <div><p className="mb-1 font-semibold">Almacenes de zona</p>
                        <ul className="space-y-0.5">{faltantes.almacenes.map((a) => <li key={a.nombre}>{a.nombre} {a.codigo && <code className="text-muted-foreground">{a.codigo}</code>}</li>)}</ul></div>
                    )}
                    {faltantes.tecnicos.length > 0 && (
                      <div><p className="mb-1 font-semibold">Técnicos (almacén dentro de su zona)</p>
                        <ul className="space-y-0.5">{faltantes.tecnicos.map((t) => (
                          <li key={t.dni || t.nombre}>{t.nombre}{t.dni && <span className="text-muted-foreground"> · DNI {t.dni}</span>} <code className="text-muted-foreground">{t.codigo}</code>
                            <span className="text-muted-foreground"> → {t.zona}</span>{t.yaExiste && <span className="text-muted-foreground"> (ya existe; solo se le crea el almacén)</span>}</li>
                        ))}</ul></div>
                    )}
                    {faltantes.productos.length > 0 && (
                      <div><p className="mb-1 font-semibold">Productos</p>
                        <ul className="space-y-0.5">{faltantes.productos.map((p) => <li key={p.sku}><code>{p.sku}</code> {p.nombre}{p.requiereSerie && <span className="text-muted-foreground"> · con serie</span>}</li>)}</ul></div>
                    )}
                  </div>
                )}
              </Panel>
            )}

            {resultado ? (
              <Panel title={<><CheckCircle2 className="h-3.5 w-3.5" /> Resultado</>} className="mb-4">
                <p className="text-[13px]"><b>{resultado.creados.length}</b> transferencia(s) creadas en borrador. Revísalas, envíalas a revisión y sigue el flujo normal.</p>
                {resultado.creados.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-2 text-[12px]">
                    {resultado.creados.map((c) => (
                      <li key={c.id}><Link href={`/transferencias/${c.id}`} className="rounded border border-border px-2 py-1 font-mono hover:bg-muted">{c.referencia ?? c.nOperacion}</Link></li>
                    ))}
                  </ul>
                )}
                {resultado.fallidos.length > 0 && (
                  <ul className="mt-3 space-y-1 text-[12px] text-danger">
                    {resultado.fallidos.map((f, i) => <li key={i}><b>{f.nOperacion || "(sin número)"}</b>: {f.error}</li>)}
                  </ul>
                )}
                <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/transferencias">Ir a Transferencias <ArrowRight className="h-4 w-4" /></Link></Button>
              </Panel>
            ) : (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[12.5px]">
                  <input type="checkbox" checked={soloProblemas} onChange={(e) => setSoloProblemas(e.target.checked)} /> Ver solo las que tienen problemas
                </label>
                <Button type="button" onClick={() => void crear()} disabled={paso !== "" || resumen.crear === 0}>
                  {paso === "creando" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {resumen.crear === 0 ? "No hay nada que se pueda transferir" : `Crear ${resumen.crear} transferencia(s) en borrador (${resumen.lineasOk} líneas)`}
                </Button>
              </div>
            )}

            <div className="space-y-2">
              {visibles.map((o) => {
                const open = abierta === o.nOperacion;
                const mal = o.lineas.length - o.lineasOk;
                return (
                  <section key={o.nOperacion} className={cn("rounded-lg border bg-card", o.error ? "border-danger/40" : "border-border")}>
                    <button type="button" onClick={() => setAbierta(open ? null : o.nOperacion)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left sm:px-4">
                      {open ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-[13px]">
                          <b className="font-mono">{o.nOperacion || "(sin número)"}</b>
                          {o.tipoOperacion && <span className="text-[12px] text-muted-foreground">{OPERACION[o.tipoOperacion]}</span>}
                          {o.error ? <StatusPill tone="danger">No se crea</StatusPill> : mal > 0 ? <StatusPill tone="warn">{mal} línea(s) no van</StatusPill> : <StatusPill tone="ok">Todo OK</StatusPill>}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-muted-foreground">
                          {o.origen ? o.origen.ubicacion : "¿origen?"} → {o.destino ? `${o.destino.nombre} (${o.destino.ubicacion})` : "¿destino?"}
                          {o.guia && <> · Guía {o.guia}</>}
                        </p>
                        {o.error && <p className="mt-1 flex items-start gap-1 text-[12px] text-danger"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {o.error}</p>}
                      </div>
                      <span className="shrink-0 text-[12px] tabular-nums"><span className="text-ok">{o.lineasOk}</span>/{o.lineas.length}</span>
                    </button>
                    {open && (
                      <div className="overflow-x-auto border-t border-border">
                        <table className="w-full text-[12.5px]">
                          <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                            <tr className="border-b border-border">
                              <th className="px-3 py-2 font-semibold">Estado</th>
                              <th className="px-3 py-2 font-semibold">SKU</th>
                              <th className="px-3 py-2 font-semibold">Producto</th>
                              <th className="px-3 py-2 text-right font-semibold">Cant.</th>
                              <th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Disponible</th>
                              <th className="px-3 py-2 font-semibold">Series / detalle</th>
                            </tr>
                          </thead>
                          <tbody>
                            {o.lineas.map((l, i) => {
                              const ok = !o.error && l.estado === "ok";
                              return (
                                <tr key={i} className={cn("border-b border-border last:border-0 align-top", !ok && !o.error && "bg-danger/5")}>
                                  <td className="whitespace-nowrap px-3 py-2">
                                    {o.error ? <span className="text-muted-foreground">—</span> : ok ? <StatusPill tone="ok">OK</StatusPill> : <StatusPill tone="danger">{ETIQUETA[l.estado] ?? l.estado}</StatusPill>}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[11.5px]">{l.sku}</td>
                                  <td className="px-3 py-2">{l.producto}</td>
                                  <td className="px-3 py-2 text-right tabular-nums">{l.cantidad}</td>
                                  <td className="hidden px-3 py-2 text-right tabular-nums text-muted-foreground sm:table-cell">{l.disponible ?? "—"}</td>
                                  <td className="px-3 py-2">
                                    {l.series.length > 0 && (
                                      <span className="flex flex-wrap gap-1">
                                        {l.series.slice(0, 12).map((s) => (
                                          <code key={s} className={cn("rounded border px-1.5 py-0.5 text-[11px]", l.seriesMal.includes(s) ? "border-danger/50 text-danger line-through" : "border-border")}>{s}</code>
                                        ))}
                                        {l.series.length > 12 && <span className="text-[11px] text-muted-foreground">+{l.series.length - 12}</span>}
                                      </span>
                                    )}
                                    {!ok && !o.error && l.detalle && <p className="mt-1 text-[11.5px] text-danger">{l.detalle} · no se incluye</p>}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
