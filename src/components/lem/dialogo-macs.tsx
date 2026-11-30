"use client";
// "Completar MAC desde Excel": se pegan las filas del Excel del operador (serie + MAC / CM MAC / MTA MAC),
// Pirwa revisa cada fila (existe la serie, MAC válida, no repetida) y luego guarda solo esos datos.
import { useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { StatusPill, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { leerTablaEquipos } from "@/lib/series-excel";

type Estado = "actualiza" | "sin_cambios" | "no_existe" | "mac_invalida" | "mac_repetida" | "serie_repetida";
interface Resultado { serie: string; mac: string | null; cmMac: string | null; mtaMac: string | null; estado: Estado; detalle: string }
const META: Record<Estado, { label: string; tone: Tono }> = {
  actualiza: { label: "Se actualiza", tone: "ok" },
  sin_cambios: { label: "Sin cambios", tone: "neutral" },
  no_existe: { label: "No está en Pirwa", tone: "warn" },
  mac_invalida: { label: "MAC no válida", tone: "danger" },
  mac_repetida: { label: "MAC repetida", tone: "danger" },
  serie_repetida: { label: "Serie repetida", tone: "warn" },
};

export function DialogoMacs({ abierto, onCerrar, onGuardado }: { abierto: boolean; onCerrar: () => void; onGuardado: () => void }) {
  const [texto, setTexto] = useState("");
  const [revision, setRevision] = useState<{ resultados: Resultado[]; porActualizar: number } | null>(null);
  const [trabajando, setTrabajando] = useState<"revisar" | "guardar" | null>(null);
  const tabla = leerTablaEquipos(texto);

  const enviar = async (guardar: boolean) => {
    setTrabajando(guardar ? "guardar" : "revisar");
    try {
      const r = await fetch("/api/v1/equipos/macs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filas: tabla.filas, guardar }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      if (guardar) {
        toast({ title: `${j.actualizados} equipo${j.actualizados === 1 ? "" : "s"} actualizado${j.actualizados === 1 ? "" : "s"}` });
        setTexto(""); setRevision(null);
        onGuardado();
        onCerrar();
      } else {
        setRevision(j);
      }
    } catch (e) {
      toast({ title: "No se pudo completar", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setTrabajando(null);
    }
  };

  const conteo = (revision?.resultados ?? []).reduce<Partial<Record<Estado, number>>>((m, r) => ({ ...m, [r.estado]: (m[r.estado] ?? 0) + 1 }), {});

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && !trabajando && onCerrar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Completar MAC desde Excel</DialogTitle>
          <DialogDescription>
            Pega las filas del Excel del operador. Con títulos (SERIE, MAC, CM MAC, MTA MAC) se reconocen solas; sin títulos, el orden es Serie · MAC · CM MAC · MTA MAC.
            Solo se completan esos datos de equipos que ya están en Pirwa.
          </DialogDescription>
        </DialogHeader>

        {!revision ? (
          <>
            <Textarea
              rows={10} value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder={"SERIE\tMAC\tCM MAC\nZTEG1A2B3C\t00:1A:2B:3C:4D:5E\t00:1A:2B:3C:4D:5F"}
              className="font-mono text-[12px]" aria-label="Filas del Excel"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
              <span>{tabla.filas.length ? `${tabla.filas.length} fila${tabla.filas.length === 1 ? "" : "s"} leída${tabla.filas.length === 1 ? "" : "s"}${tabla.conCabecera ? " · columnas por título" : ""}` : "Pega o sube un CSV"}</span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 font-medium text-foreground hover:bg-accent">
                <FileUp className="h-3.5 w-3.5" /> Subir CSV
                <input type="file" accept=".csv,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setTexto(await f.text()); e.target.value = ""; }} />
              </label>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5 text-[12px]">
              {(Object.keys(META) as Estado[]).filter((k) => conteo[k]).map((k) => (
                <StatusPill key={k} tone={META[k].tone}>{META[k].label} · {conteo[k]}</StatusPill>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border">
              <table className="w-full text-[12px]">
                <thead className="sticky top-0 bg-muted text-[11px] text-muted-foreground">
                  <tr className="[&>th]:px-2.5 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-medium"><th>Serie</th><th>MAC</th><th>Resultado</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {revision.resultados.slice(0, 500).map((r, i) => (
                    <tr key={i} className="[&>td]:px-2.5 [&>td]:py-1.5">
                      <td className="font-mono font-semibold">{r.serie}</td>
                      <td className="font-mono text-muted-foreground">{[r.mac, r.cmMac, r.mtaMac].filter(Boolean).join(" · ") || "—"}</td>
                      <td><StatusPill tone={META[r.estado].tone}>{META[r.estado].label}</StatusPill> <span className="ml-1 text-[11px] text-muted-foreground">{r.detalle}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          {revision ? (
            <>
              <Button variant="outline" size="sm" disabled={!!trabajando} onClick={() => setRevision(null)}>Volver</Button>
              <Button size="sm" disabled={!revision.porActualizar || !!trabajando} onClick={() => enviar(true)}>
                {trabajando === "guardar" && <Loader2 className="h-4 w-4 animate-spin" />} Guardar {revision.porActualizar}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={!tabla.filas.length || !!trabajando} onClick={() => enviar(false)}>
                {trabajando === "revisar" && <Loader2 className="h-4 w-4 animate-spin" />} Revisar
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
