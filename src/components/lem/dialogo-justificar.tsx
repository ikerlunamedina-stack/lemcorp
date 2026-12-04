"use client";
// Ventana para justificar una tardanza, falta, salida temprana u olvido de marca.
// - La persona justifica sus días (hasta 30 días atrás): queda "Por revisar" hasta que logística decida.
// - Logística puede registrarla para otra persona (`personas`): queda aprobada.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Field, selectCorp } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos } from "@/lib/hooks/use-datos";
import { TIPO_JUSTIFICACION, horaPeru, type TipoJustificacion } from "@/lib/personal-meta";

export function DialogoJustificar({
  abierto, onCerrar, onListo, personas, diaInicial, tipoInicial,
}: {
  abierto: boolean;
  onCerrar: () => void;
  onListo?: () => void;
  /** Solo logística: para registrar a nombre de otra persona */
  personas?: { id: string; nombre: string }[];
  diaInicial?: string;
  tipoInicial?: TipoJustificacion;
}) {
  const hoy = horaPeru().dia;
  const [dia, setDia] = useState(diaInicial ?? hoy);
  const [tipo, setTipo] = useState<TipoJustificacion>(tipoInicial ?? "TARDANZA");
  const [motivo, setMotivo] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [guardando, setGuardando] = useState(false);

  const enviar = async () => {
    setGuardando(true);
    try {
      const r = await fetch("/api/v1/justificaciones", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dia, tipo, motivo, usuarioId: usuarioId || null }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error ?? "No se pudo enviar");
      toast({ title: j.justificacion.estado === "APROBADA" ? "Justificación registrada" : "Justificación enviada", description: j.justificacion.estado === "APROBADA" ? undefined : "Logística la revisará." });
      olvidarDatos("/api/v1/justificaciones");
      olvidarDatos("/api/v1/personal");
      olvidarDatos("/api/v1/avisos");
      setMotivo("");
      onListo?.();
      onCerrar();
    } catch (e) {
      toast({ title: "No se pudo enviar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Justificar</DialogTitle>
          <DialogDescription>
            {personas ? "Si eliges a otra persona, queda aprobada al guardar." : "Explica qué pasó. Logística la aprobará o rechazará."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {personas && (
            <Field label="Persona">
              <select className={selectCorp} value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
                <option value="">Yo</option>
                {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Día"><Input type="date" value={dia} max={hoy} onChange={(e) => setDia(e.target.value)} /></Field>
            <Field label="Qué justificas">
              <select className={selectCorp} value={tipo} onChange={(e) => setTipo(e.target.value as TipoJustificacion)}>
                {(Object.keys(TIPO_JUSTIFICACION) as TipoJustificacion[]).map((t) => <option key={t} value={t}>{TIPO_JUSTIFICACION[t]}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Motivo" hint="Ej.: cita médica (traigo la constancia), tráfico por accidente en la vía, falla del celular…">
            <Textarea rows={4} maxLength={1000} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCerrar}>Cancelar</Button>
            <Button type="button" onClick={() => void enviar()} disabled={guardando || motivo.trim().length < 5}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />} {usuarioId ? "Registrar" : "Enviar"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
