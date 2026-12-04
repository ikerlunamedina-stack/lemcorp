"use client";
// Ventana "Validar seleccionados": primero revisa (sin cambiar nada) cuáles se pueden llevar a Hecho y por qué no los demás;
// luego valida SOLO los que están bien. Un documento con algo mal (sin guía, sin stock, series fuera de lugar…) no se toca.
import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { StatusPill } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos } from "@/lib/hooks/use-datos";
import { ESTADO_DOC, type ClaseDoc, type EstadoDoc } from "@/lib/documentos-meta";

interface Revision { id: string; referencia: string | null; estado: EstadoDoc; ok: boolean; motivo: string | null; pasos: string[]; guiaAuto?: boolean }
const PASO: Record<string, string> = { revision: "enviar a revisión", aprobar: "aprobar", validar: "validar" };

async function post<T>(clase: ClaseDoc, body: unknown): Promise<T> {
  const r = await fetch(`/api/v1/documentos/masivo?clase=${clase}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: "Respuesta no válida del servidor" }));
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j as T;
}

export function ValidarMasivo({ clase, ids, onCerrar, onListo }: { clase: ClaseDoc; ids: string[]; onCerrar: () => void; onListo: (validados: string[]) => void }) {
  const [revision, setRevision] = useState<Revision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validando, setValidando] = useState(false);

  const clave = ids.join(",");
  useEffect(() => {
    let vivo = true;
    post<{ documentos: Revision[] }>(clase, { accion: "revisar", ids: clave.split(",") })
      .then((r) => vivo && setRevision(r.documentos))
      .catch((e) => vivo && setError(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [clase, clave]);

  const buenos = (revision ?? []).filter((r) => r.ok);
  const malos = (revision ?? []).filter((r) => !r.ok);

  const validar = async () => {
    setValidando(true);
    try {
      const r = await post<{ validados: string[]; fallidos: { referencia: string | null; motivo: string }[]; aviso: string | null }>(clase, { accion: "validar", ids: buenos.map((b) => b.id) });
      olvidarDatos(`/api/v1/documentos?clase=${clase}`);
      toast({
        title: `${r.validados.length} documento(s) validados`,
        description: r.fallidos.length ? `${r.fallidos.length} no se validaron: ${r.fallidos.slice(0, 2).map((f) => `${f.referencia ?? ""} ${f.motivo}`).join(" · ")}` : r.aviso ?? "El stock ya se movió.",
        variant: r.fallidos.length ? "destructive" : undefined,
      });
      onListo(r.validados);
      onCerrar();
    } catch (e) {
      toast({ title: "No se pudo validar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setValidando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !validando && onCerrar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Validar {ids.length} documento(s)</DialogTitle>
          <DialogDescription>
            Cada uno pasa por lo que le falte (revisión, aprobación y validación) y el stock se mueve. Primero Pirwa revisa todo:
            si un documento tiene algo mal, no se valida.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger/10 p-3 text-[12.5px] text-danger"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</p>
        ) : !revision ? (
          <p className="flex items-center gap-2 py-8 text-[12.5px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Revisando stock, series y guías…</p>
        ) : (
          <div className="max-h-[55vh] space-y-3 overflow-y-auto">
            <p className="text-[12.5px]">
              <b className="text-ok">{buenos.length}</b> se pueden validar · <b className={malos.length ? "text-danger" : ""}>{malos.length}</b> tienen algo mal y no se tocarán
            </p>
            {buenos.some((b) => b.guiaAuto) && (
              <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
                {buenos.filter((b) => b.guiaAuto).length} no tienen guía de remisión: Pirwa les pondrá una guía automática (GR-000001, GR-000002…) al validarlos.
              </p>
            )}
            <ul className="divide-y divide-border rounded-md border border-border">
              {[...malos, ...buenos].map((r) => (
                <li key={r.id} className="flex items-start gap-2 px-3 py-2 text-[12.5px]">
                  {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <b className="font-mono">{r.referencia ?? "—"}</b>
                      {r.estado && ESTADO_DOC[r.estado] && <StatusPill tone={ESTADO_DOC[r.estado].tone}>{ESTADO_DOC[r.estado].label}</StatusPill>}
                    </p>
                    <p className={r.ok ? "text-muted-foreground" : "text-danger"}>
                      {r.ok ? `Listo: ${r.pasos.map((p) => PASO[p] ?? p).join(" → ")}${r.guiaAuto ? " · se le pondrá guía automática" : ""}` : r.motivo}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar} disabled={validando}>Cancelar</Button>
          <Button onClick={() => void validar()} disabled={validando || !buenos.length}>
            {validando ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {buenos.length ? `Validar ${buenos.length} documento(s)` : "Ninguno se puede validar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
