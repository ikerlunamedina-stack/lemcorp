"use client";
// Carga masiva de SOT (logística): se pegan desde Excel o se sube un CSV. Cada fila crea una liquidación
// "Por llenar" asignada a su técnico, para que él solo la rellene desde su celular (la SOT no la escribe el técnico).
// El técnico se indica con su DNI (lo más cómodo), el código de su almacén o su nombre: Pirwa pone el nombre solo.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Download, FileUp, Loader2, Upload } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { PageBody, StatusPill } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { descargarCsv } from "@/lib/documentos-meta";
import { limpiarDni } from "@/lib/dni";
import { normalizarNombre } from "@/lib/normalizar";

interface AlmacenOpt { id: string; nombre: string; codigo: string | null; activo: boolean; persona: { nombre: string } | null }
interface PersonaDni { documento: string | null; activo: boolean; almacen: { id: string } | null }
interface Fila { n: number; sot: string; tecnico: string; cliente: string; documento: string; direccion: string; tecnicoNombre?: string; tecnicoDni?: string; error?: string }
interface Resultado { creadas: number; errores: { fila: number; sot: string; error: string }[] }

const normSot = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");

/** Filas pegadas de Excel (tabulador) o CSV (; o ,). Ignora la cabecera si la primera celda dice "SOT". */
function parsear(texto: string): string[][] {
  const lineas = texto.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (!lineas.length) return [];
  const sep = lineas[0].includes("\t") ? "\t" : lineas[0].includes(";") ? ";" : ",";
  const filas = lineas.map((l) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1")));
  return normalizarNombre(filas[0][0] ?? "").startsWith("SOT") ? filas.slice(1) : filas;
}

export default function CargarSotPage() {
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [personas, setPersonas] = useState<PersonaDni[]>([]);
  const [existentes, setExistentes] = useState<Set<string>>(new Set());
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/v1/estructura", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/ordenes", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/v1/personas", { cache: "no-store" }).then((r) => r.json()).catch(() => ({ personas: [] })),
    ]).then(([e, o, p]) => {
      setPersonas(p.personas ?? []);
      setAlmacenes((e.empresas?.[0]?.obras ?? []).flatMap((ob: { activo: boolean; almacenes: AlmacenOpt[] }) => ob.activo ? ob.almacenes.filter((a) => a.activo) : []));
      setExistentes(new Set((o.ordenes ?? []).map((x: { numero: string }) => x.numero)));
    }).catch((err) => toast({ title: "No se pudo cargar", description: String(err?.message ?? err), variant: "destructive" }));
  }, []);

  // Mismo orden que el servidor: código del almacén → DNI del técnico → nombre
  const buscarTecnico = useMemo(() => {
    const porId = new Map(almacenes.map((a) => [a.id, a]));
    const porCodigo = new Map(almacenes.filter((a) => a.codigo).map((a) => [a.codigo!.toUpperCase(), a]));
    const porDni = new Map<string, AlmacenOpt>();
    for (const p of personas) {
      const a = p.almacen && porId.get(p.almacen.id);
      if (p.documento && a) porDni.set(limpiarDni(p.documento), a);
    }
    const porNombre = new Map<string, AlmacenOpt>();
    for (const a of almacenes) { porNombre.set(normalizarNombre(a.nombre), a); if (a.persona) porNombre.set(normalizarNombre(a.persona.nombre), a); }
    return (t: string) => {
      const porCod = porCodigo.get(t.trim().toUpperCase());
      if (porCod) return { a: porCod };
      const dni = limpiarDni(t);
      const porD = dni ? porDni.get(dni) : undefined;
      if (porD) return { a: porD, dni };
      const porN = porNombre.get(normalizarNombre(t));
      return porN ? { a: porN } : null;
    };
  }, [almacenes, personas]);

  const filas = useMemo<Fila[]>(() => {
    const vistas = new Set<string>();
    return parsear(texto).map((c, i) => {
      const f: Fila = { n: i + 1, sot: normSot(c[0] ?? ""), tecnico: c[1] ?? "", cliente: c[2] ?? "", documento: c[3] ?? "", direccion: c[4] ?? "" };
      const r = buscarTecnico(f.tecnico);
      const a = r?.a;
      f.tecnicoNombre = a ? (a.persona?.nombre ?? a.nombre) : undefined;
      f.tecnicoDni = r?.dni;
      if (!f.sot) f.error = "Falta la SOT";
      else if (vistas.has(f.sot)) f.error = "SOT repetida en la carga";
      else if (existentes.has(f.sot)) f.error = "La SOT ya existe";
      else if (!a) f.error = /^\d{8}$/.test(limpiarDni(f.tecnico)) ? `Ningún técnico tiene el DNI ${limpiarDni(f.tecnico)}` : `Técnico «${f.tecnico || "—"}» no encontrado`;
      if (f.sot) vistas.add(f.sot);
      return f;
    });
  }, [texto, buscarTecnico, existentes]);
  const validas = filas.filter((f) => !f.error);

  const subirArchivo = async (file: File) => setTexto(await file.text());
  const plantilla = () => descargarCsv("plantilla-sot.csv", ["SOT", "DNI del técnico (o código / nombre)", "Cliente", "DNI/RUC del cliente", "Dirección"],
    [["12345678", "DNI del técnico", "Nombre del cliente", "10000001", "Av. Ejemplo 123"]]);

  const crear = async () => {
    setEnviando(true);
    try {
      const r = await fetch("/api/v1/ordenes/carga", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filas: validas.map((f) => ({ sot: f.sot, tecnico: f.tecnico, cliente: f.cliente || undefined, documento: f.documento || undefined, direccion: f.direccion || undefined })) }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
      setResultado(j);
      setExistentes((s) => new Set([...s, ...validas.map((f) => f.sot)]));
      setTexto("");
      toast({ title: `${j.creadas} SOT cargadas`, description: j.errores.length ? `${j.errores.length} con error` : "Los técnicos ya las ven para rellenar" });
    } catch (e) {
      toast({ title: "No se pudo cargar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally { setEnviando(false); }
  };

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href="/liquidaciones" className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Volver a Liquidaciones"><ArrowLeft className="h-4 w-4" /></Link>
            <div>
              <h1 className="text-[20px] font-semibold tracking-tight">Cargar SOT</h1>
              <p className="text-[12.5px] text-muted-foreground">Logística carga las SOT con su técnico; el técnico solo las rellena desde su celular.</p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={plantilla}><Download className="h-4 w-4" /> Plantilla CSV</Button>
        </div>

        {resultado && (
          <div className="mb-4 rounded-lg border border-ok/30 bg-ok/10 p-3 text-[13px]">
            <p className="flex items-center gap-1.5 font-semibold"><CheckCircle2 className="h-4 w-4 text-ok" /> {resultado.creadas} SOT creadas.</p>
            {resultado.errores.length > 0 && (
              <ul className="mt-1 text-[12px] text-warn">{resultado.errores.slice(0, 10).map((e) => <li key={`${e.fila}-${e.sot}`}>Fila {e.fila} ({e.sot || "sin SOT"}): {e.error}</li>)}</ul>
            )}
            <Link href="/liquidaciones" className="mt-1 inline-block text-[12.5px] font-semibold text-primary hover:underline">Ver liquidaciones →</Link>
          </div>
        )}

        <section className="mb-4 rounded-lg border border-border bg-card p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12.5px] font-semibold">Pega las filas desde Excel</p>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[12px] font-medium hover:bg-accent">
              <FileUp className="h-3.5 w-3.5" /> Subir CSV
              <input type="file" accept=".csv,.txt" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void subirArchivo(f); e.target.value = ""; }} />
            </label>
          </div>
          <p className="mb-2 text-[12px] text-muted-foreground">
            Columnas en este orden: <strong className="text-foreground">SOT</strong> · <strong className="text-foreground">DNI del técnico</strong> (también vale el código de su almacén o su nombre; Pirwa pone el nombre solo) · Cliente · DNI/RUC del cliente · Dirección. La fila de títulos se ignora.
          </p>
          <Textarea rows={8} value={texto} onChange={(e) => { setTexto(e.target.value); setResultado(null); }} placeholder={"SOT\tDNI técnico\tCliente\tDNI cliente\tDirección\n12345678\t40000001\tJuan Pérez\t10000001\tAv. Ejemplo 123"} className="font-mono text-[12px]" aria-label="Filas de SOT" />
        </section>

        {filas.length > 0 && (
          <section className="rounded-lg border border-border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
              <p className="text-[12.5px] font-semibold">
                Vista previa: {filas.length} fila(s) · <span className="text-ok">{validas.length} correctas</span>
                {filas.length - validas.length > 0 && <> · <span className="text-danger">{filas.length - validas.length} con error (no se cargan)</span></>}
              </p>
              <Button size="sm" disabled={!validas.length || enviando} onClick={crear}>
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Cargar {validas.length} SOT
              </Button>
            </header>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-[12.5px]">
                <thead className="sticky top-0 bg-surface text-left text-[11.5px] text-muted-foreground">
                  <tr><th className="h-8 px-3">#</th><th className="px-3">SOT</th><th className="px-3">Técnico</th><th className="px-3">Cliente</th><th className="px-3">DNI/RUC cliente</th><th className="px-3">Dirección</th><th className="px-3">Estado</th></tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.n} className="border-t border-border/70">
                      <td className="px-3 py-1.5 text-muted-foreground tabular-nums">{f.n}</td>
                      <td className="px-3 py-1.5 font-mono font-semibold">{f.sot || "—"}</td>
                      <td className="px-3 py-1.5">
                        {f.tecnicoNombre
                          ? <span className="block leading-tight">{f.tecnicoNombre}{f.tecnicoDni && <span className="block font-mono text-[11px] text-muted-foreground">DNI {f.tecnicoDni}</span>}</span>
                          : <span className="text-muted-foreground">{f.tecnico || "—"}</span>}
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-1.5">{f.cliente || "—"}</td>
                      <td className="px-3 py-1.5 font-mono">{f.documento || "—"}</td>
                      <td className="max-w-[240px] truncate px-3 py-1.5 text-muted-foreground">{f.direccion || "—"}</td>
                      <td className="px-3 py-1.5">{f.error ? <StatusPill tone="danger">{f.error}</StatusPill> : <StatusPill tone="ok">Correcta</StatusPill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </PageBody>
    </AppShell>
  );
}
