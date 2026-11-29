"use client";
// Tarjeta de la alarma del horario: hora grande, actividad, campana con ondas mientras suena,
// Detener / Posponer 5 min / Ver horario. Colores sobrios del sistema (cobre apagado), sin nada chillón.
import { useEffect, useState } from "react";
import { BellRing, BellOff, CalendarClock, Clock3, MonitorSmartphone, Volume2 } from "lucide-react";
import { PirwaMark } from "@/components/lem/pirwa-logo";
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
  // ¿sigue sonando? (para las ondas y el texto); el tono se corta solo al minuto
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

  const animada = sonando || !!datos.sinSonido;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="alarma-titulo">
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm anim-fade-in" aria-hidden="true" />
      <div className="alarma-tarjeta relative w-full max-w-[360px] overflow-hidden rounded-3xl border border-border bg-card shadow-2xl">
        {/* Franja superior con la marca */}
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
          <PirwaMark size={17} />
          <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <CalendarClock className="h-3.5 w-3.5" /> Horario del almacén
          </span>
        </div>

        <div className="px-6 pb-5 pt-9 text-center">
          {/* Campana con ondas */}
          <div className={cn("relative mx-auto h-[72px] w-[72px]", animada && "alarma-sonando")}>
            <span className="alarma-onda" /><span className="alarma-onda" /><span className="alarma-onda" />
            <span className="relative flex h-full w-full items-center justify-center rounded-full bg-primary/12 ring-1 ring-primary/25">
              {datos.sinSonido
                ? <BellOff className="h-8 w-8 text-primary" strokeWidth={1.8} />
                : <BellRing className="alarma-icono h-8 w-8 text-primary" strokeWidth={1.8} />}
            </span>
          </div>

          <p className="mt-5 text-[44px] font-semibold leading-none tracking-tight tabular-nums">{datos.hora}</p>
          <h2 id="alarma-titulo" className="mt-3 text-[18px] font-semibold leading-snug">
            {datos.actividades[0]}
          </h2>
          {datos.actividades.length > 1 && (
            <p className="mt-1 text-[13px] text-muted-foreground">y también: {datos.actividades.slice(1).join(" · ")}</p>
          )}
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[12px] text-muted-foreground tabular-nums">
            <Clock3 className="h-3.5 w-3.5" /> {datos.hora} – {datos.horaFin}
            {datos.pospuesta && <span className="text-primary">· pospuesta</span>}
          </p>

          {datos.sinSonido && (
            <button
              type="button" onClick={onActivarSonido}
              className="press mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/15"
            >
              <Volume2 className="h-4 w-4" /> El navegador bloqueó el sonido · Activar
            </button>
          )}
        </div>

        <div className="space-y-2 border-t border-border bg-muted/30 px-5 py-4">
          <button
            type="button" onClick={onDetener} autoFocus
            className="press flex h-12 w-full items-center justify-center rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground shadow-sm transition-all hover:brightness-105"
          >
            Detener
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onPosponer} className="press h-10 rounded-xl border border-border bg-card text-[13px] font-medium transition-colors hover:bg-accent">
              Posponer 5 min
            </button>
            <button type="button" onClick={onVer} className="press h-10 rounded-xl border border-border bg-card text-[13px] font-medium transition-colors hover:bg-accent">
              Ver horario
            </button>
          </div>
          {permiso === "default" && (
            <button
              type="button" onClick={() => void pedirPermisoAvisos().then(setPermiso)}
              className="mx-auto flex items-center gap-1.5 pt-1 text-[11.5px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              <MonitorSmartphone className="h-3.5 w-3.5" /> Avisarme también cuando esté en otra ventana
            </button>
          )}
          <p className="pt-0.5 text-center text-[10.5px] text-muted-foreground">
            {sonando ? "Suena hasta 1 minuto · Esc para detener" : datos.sinSonido ? "Sin sonido" : "La alarma dejó de sonar"}
          </p>
        </div>
      </div>
    </div>
  );
}
