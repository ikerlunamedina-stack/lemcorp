"use client";
// Aviso de la alarma del horario, con el mismo estilo sobrio de los diálogos del sistema:
// cabecera con ícono y estado, datos de la actividad (inicio / fin) y botones abajo a la derecha.
// Sin animaciones llamativas: solo un punto que late mientras suena.
import { useEffect, useState } from "react";
import { BellOff, BellRing, MonitorSmartphone, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { alarmaSonando } from "@/lib/alarma";
import { pedirPermisoAvisos, permisoAvisos, type PermisoAvisos } from "@/lib/avisos-sistema";
import { cn } from "@/lib/utils";

export interface DatosAlarma {
  hora: string; // "8:00 AM"
  horaFin: string; // "9:00 AM"
  actividades: string[];
  sinSonido?: boolean;
  pospuesta?: boolean;
}

export function AlarmaHorario({ datos, onDetener, onPosponer, onVer, onActivarSonido }: {
  datos: DatosAlarma;
  onDetener: () => void;
  onPosponer: () => void;
  onVer: () => void;
  onActivarSonido: () => void;
}) {
  // ¿sigue sonando? (el tono se corta solo al minuto)
  const [sonando, setSonando] = useState(true);
  useEffect(() => {
    const t = setInterval(() => setSonando(alarmaSonando()), 700);
    return () => clearInterval(t);
  }, []);
  // La tarjeta solo se pinta en el navegador (cuando suena), así que se puede leer el permiso al crearla
  const [permiso, setPermiso] = useState<PermisoAvisos>(() => permisoAvisos());

  // Esc = detener
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onDetener(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onDetener]);

  const estado = datos.sinSonido ? "Sin sonido" : sonando ? "Sonando · hasta 1 min" : "Silenciada";
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="alarma-titulo">
      <div className="absolute inset-0 bg-black/50 anim-fade-in" aria-hidden="true" />
      <div className="alarma-tarjeta relative w-full max-w-[440px] overflow-hidden rounded-lg border border-border bg-card shadow-lg">
        {/* Cabecera */}
        <div className="flex items-center gap-3 border-b border-border px-5 py-3.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
            {datos.sinSonido ? <BellOff className="h-4 w-4" /> : <BellRing className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold leading-tight">Alarma de horario</p>
            <p className="text-[12px] text-muted-foreground">Horario del almacén{datos.pospuesta ? " · pospuesta" : ""}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
            <span className={cn("h-1.5 w-1.5 rounded-full", sonando && !datos.sinSonido ? "bg-primary motion-safe:animate-pulse" : "bg-muted-foreground/50")} />
            {estado}
          </span>
        </div>

        {/* Actividad */}
        <div className="px-5 py-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Actividad</p>
          <h2 id="alarma-titulo" className="mt-0.5 text-[16px] font-semibold leading-snug">{datos.actividades[0]}</h2>
          {datos.actividades.length > 1 && (
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">También: {datos.actividades.slice(1).join(" · ")}</p>
          )}
          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-[12px]">
            <div className="bg-card px-3 py-2">
              <dt className="text-muted-foreground">Inicio</dt>
              <dd className="text-[15px] font-semibold tabular-nums">{datos.hora}</dd>
            </div>
            <div className="bg-card px-3 py-2">
              <dt className="text-muted-foreground">Fin</dt>
              <dd className="text-[15px] font-semibold tabular-nums">{datos.horaFin}</dd>
            </div>
          </dl>
          {datos.sinSonido && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-[12px]">
              <span className="text-muted-foreground">El navegador bloqueó el sonido.</span>
              <button type="button" onClick={onActivarSonido} className="inline-flex shrink-0 items-center gap-1.5 font-medium text-primary hover:underline">
                <Volume2 className="h-3.5 w-3.5" /> Activar sonido
              </button>
            </div>
          )}
        </div>

        {/* Pie: solo los botones, a la derecha (el estado ya está en la cabecera) */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/30 px-5 py-3">
          {permiso === "default" ? (
            <button
              type="button" onClick={() => void pedirPermisoAvisos().then(setPermiso)} title="Avisarme también cuando esté en otra ventana o programa"
              className="mr-auto inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground hover:underline"
            >
              <MonitorSmartphone className="h-3.5 w-3.5" /> Avisos fuera de Pirwa
            </button>
          ) : null}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onPosponer}>Posponer 5 min</Button>
            <Button variant="outline" size="sm" onClick={onVer}>Ver horario</Button>
            <Button size="sm" onClick={onDetener} autoFocus>Detener</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
