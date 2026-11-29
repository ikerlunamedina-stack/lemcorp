"use client";
// Aviso de la alarma del horario: solo la campana, el nombre de la actividad y "Detener".
// (Si el navegador bloqueó el sonido, un enlace pequeño para activarlo.) Esc también detiene.
import { useEffect } from "react";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface DatosAlarma {
  hora: string; // "8:00 AM" (para el aviso del sistema)
  horaFin: string;
  actividades: string[];
  sinSonido?: boolean;
}

export function AlarmaHorario({ datos, onDetener, onActivarSonido }: {
  datos: DatosAlarma;
  onDetener: () => void;
  onActivarSonido: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onDetener(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onDetener]);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="alarma-titulo">
      <div className="absolute inset-0 bg-black/50 anim-fade-in" aria-hidden="true" />
      <div className="alarma-tarjeta relative w-full max-w-[340px] rounded-lg border border-border bg-card p-5 shadow-lg">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
            <BellRing className="h-[18px] w-[18px]" />
          </span>
          <h2 id="alarma-titulo" className="min-w-0 text-[16px] font-semibold leading-snug">
            {datos.actividades.join(" · ")}
          </h2>
        </div>
        <Button className="mt-5 w-full" onClick={onDetener} autoFocus>Detener</Button>
        {datos.sinSonido && (
          <button type="button" onClick={onActivarSonido} className="mt-2 w-full text-center text-[12px] text-muted-foreground hover:text-foreground hover:underline">
            El navegador bloqueó el sonido · Activar
          </button>
        )}
      </div>
    </div>
  );
}
