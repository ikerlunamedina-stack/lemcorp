"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  X,
  AlertTriangle,
  Info,
  BellRing,
  Calendar,
  Eye,
} from "lucide-react";
import { speak } from "@/lib/tts";
import { detenerAlarma, sonarAlarmaUnaVez, unlockAudioManually } from "@/lib/alarma";
import { fechaLocalISO, marcarSonadoHoy, minutosDesde, yaSonoHoy } from "@/lib/horario-disparos";
import { useAuth } from "@/components/lem/auth-provider";
import { PirwaIcono } from "@/components/lem/pirwa-logo";
import { Volume2 } from "lucide-react";
import { AlarmaHorario, type DatosAlarma } from "@/components/lem/alarma-horario";
import { cerrarAvisoSistema, mostrarAvisoSistema, permisoAvisos, registrarServiceWorker } from "@/lib/avisos-sistema";

interface FullScreenNotif {
  id: string;
  titulo: string;
  cuerpo: string;
  tipo: "recordatorio" | "horario";
  textoVoz: string;
  // destino opcional al tocar "Ver"
  viewDestino?: "ia" | "horario";
  // id interno para hacer tracking
  internalKey: string;
  // si true, NO se llama a speak() (la alarma MP3 es el sonido principal)
  silent?: boolean;
  // el navegador bloqueó el sonido (nadie hizo clic en la página todavía): se muestra "Activar sonido"
  sinSonido?: boolean;
  // datos de la tarjeta de alarma del horario
  alarma?: DatosAlarma;
}

/** ¿La persona está fuera de Pirwa (otra pestaña, otro programa o navegador minimizado)? */
const fueraDePirwa = () => document.visibilityState !== "visible" || !document.hasFocus();

const AUTO_DISMISS_MS = 15_000;
/** Si Pirwa se abre más tarde que esto después de la hora de inicio, la actividad no suena (solo queda en el historial). */
const TOLERANCIA_MIN = 10;

function a12h(hora24: string): string {
  if (!hora24) return "";
  const [h, m] = hora24.split(":").map((x) => parseInt(x, 10));
  if (isNaN(h)) return hora24;
  const periodo = h >= 12 ? "PM" : "AM";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m || 0).padStart(2, "0")} ${periodo}`;
}

/** Actividad del horario personal (/api/v1/mi-horario): suena en el equipo de su dueño */
interface ActividadPersonal { id: string; titulo: string; dias: number[]; horaInicio: string; horaFin: string | null; alarma: boolean }

export function NotificationStack() {
  // Horario personal del usuario (técnico u otro): se lee de la base y se vuelve a leer al cambiarlo
  const { usuario } = useAuth();
  const esTecnicoRef = useRef(false);
  esTecnicoRef.current = usuario?.rol === "TECNICO" || !usuario?.empresaDuena;
  const personalRef = useRef<ActividadPersonal[]>([]);
  const usuarioId = usuario && !usuario.debeCambiarPassword ? usuario.id : null;
  useEffect(() => {
    if (!usuarioId) { personalRef.current = []; return; }
    let vivo = true;
    const cargar = () => {
      fetch("/api/v1/mi-horario", { cache: "no-store" }).then((r) => r.json())
        .then((j) => { if (vivo && j?.ok) personalRef.current = j.actividades; })
        .catch(() => { /* sin conexión: se queda con lo último */ });
    };
    cargar();
    const id = setInterval(cargar, 5 * 60_000);
    window.addEventListener("pirwa-horario-personal", cargar);
    return () => { vivo = false; clearInterval(id); window.removeEventListener("pirwa-horario-personal", cargar); };
  }, [usuarioId]);
  const notificaciones = useStore((s) => s.notificaciones);
  const markNotificacionLeida = useStore((s) => s.markNotificacionLeida);
  const checkRecordatorios = useStore((s) => s.checkRecordatorios);
  const marcarRecordatorioDisparado = useStore((s) => s.marcarRecordatorioDisparado);
  const addNotificacion = useStore((s) => s.addNotificacion);
  const checkHorario = useStore((s) => s.checkHorario);
  const marcarHorarioDisparado = useStore((s) => s.marcarHorarioDisparado);
  const vozEnabled = useStore((s) => s.settings.voz);
  const alarmaHorarioEnabled = useStore((s) => s.settings.alarmaHorario);
  const router = useRouter();

  // Notificación a pantalla completa (estilo iOS)
  const [fullNotif, setFullNotif] = useState<FullScreenNotif | null>(null);

  // Helper: dispara una notificación full-screen
  const dispararFull = useCallback(
    (n: FullScreenNotif) => {
      setFullNotif((prev) => prev ?? n); // solo la primera si hay varias
      // Hablar el recordatorio en voz alta si está activado
      // (salvo cuando n.silent=true → la alarma MP3 es el sonido principal)
      if (vozEnabled && !n.silent) {
        speak(n.textoVoz);
      }
    },
    [vozEnabled]
  );

  // Cerrar la notificación full-screen (y callar la alarma si sigue sonando)
  const cerrarFull = useCallback(() => {
    detenerAlarma();
    if (fullNotif) void cerrarAvisoSistema(fullNotif.internalKey);
    setFullNotif(null);
  }, [fullNotif]);

  // Si ya dio permiso para avisos del sistema, se deja listo el service worker (en celulares es obligatorio)
  useEffect(() => { if (permisoAvisos() === "granted") void registrarServiceWorker(); }, []);

  // "Activar sonido": el clic desbloquea el audio del navegador y suena en ese momento
  const activarSonido = useCallback(() => {
    unlockAudioManually();
    setTimeout(() => {
      void sonarAlarmaUnaVez().then((ok) => { if (ok) setFullNotif((n) => (n ? { ...n, sinSonido: false, alarma: n.alarma && { ...n.alarma, sinSonido: false } } : n)); });
    }, 150);
  }, []);

  // Botón "Ver": navega al destino y cierra
  const verFull = useCallback(() => {
    detenerAlarma();
    if (fullNotif) void cerrarAvisoSistema(fullNotif.internalKey);
    if (fullNotif?.viewDestino) {
      router.push(fullNotif.viewDestino === "ia" ? "/ia" : "/horario");
    }
    setFullNotif(null);
  }, [fullNotif, router]);

  // Check recordatorios cada 10 segundos (mantener patrón previo)
  useEffect(() => {
    const check = () => {
      const pendientes = checkRecordatorios();
      for (const r of pendientes) {
        addNotificacion("Recordatorio", r.texto, "recordatorio");
        marcarRecordatorioDisparado(r.id);
        // Disparar notificación full-screen estilo iOS
        dispararFull({
          id: r.id,
          internalKey: `rec-${r.id}`,
          titulo: "Recordatorio",
          cuerpo: r.texto,
          tipo: "recordatorio",
          textoVoz: `Recordatorio. ${r.texto}`,
          viewDestino: "ia",
        });
      }
    };
    check();
    const id = setInterval(check, 60000);
    return () => clearInterval(id);
  }, [checkRecordatorios, marcarRecordatorioDisparado, addNotificacion, dispararFull]);

  // Check horario — usa Web Worker para no ser throttleado en pestañas en segundo plano
  // + setInterval de respaldo + visibilitychange para check inmediato al volver a la pestaña
  useEffect(() => {
    // Suena: aviso en pantalla, sonido (hasta 1 min) y, si estás fuera de Pirwa, aviso del sistema
    const avisar = async (n: FullScreenNotif) => {
      dispararFull(n);
      if (fueraDePirwa() && n.alarma) {
        void mostrarAvisoSistema({
          titulo: `${n.alarma.hora} · ${n.alarma.actividades[0]}`,
          cuerpo: `${n.titulo} (${n.alarma.hora}${n.alarma.horaFin ? ` – ${n.alarma.horaFin}` : ""}). Toca para abrir Pirwa.`,
          tag: n.internalKey,
        });
      }
      if (alarmaHorarioEnabled) {
        const sono = await sonarAlarmaUnaVez();
        if (!sono) setFullNotif((x) => (x && x.internalKey === n.internalKey ? { ...x, sinSonido: true, alarma: x.alarma && { ...x.alarma, sinSonido: true } } : x));
      }
    };

    // "Probar alarma" (pantalla Horario): muestra la alarma de verdad sin tocar el horario guardado
    const probar = () => {
      const ahora = new Date();
      const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      void avisar({
        id: "prueba", internalKey: `prueba-${ahora.getTime()}`, titulo: "Horario del almacén", cuerpo: "Prueba de alarma",
        tipo: "horario", textoVoz: "Prueba de alarma", viewDestino: "horario", silent: true,
        alarma: { hora: a12h(hhmm(ahora)), horaFin: a12h(hhmm(new Date(ahora.getTime() + 3600_000))), actividades: ["Prueba de alarma"] },
      });
    };
    window.addEventListener("pirwa-probar-alarma", probar);

    let running = false;
    const check = async () => {
      if (running) return; // evitar checks superpuestos
      running = true;
      try {
        const fechaISO = fechaLocalISO();
        // 1) Horario personal: cada actividad con alarma suena una vez por día, a su hora
        const hoy = new Date().getDay();
        const personales = personalRef.current.filter((a) => {
          if (!a.alarma || !a.dias.includes(hoy) || yaSonoHoy(`personal-${a.id}`, fechaISO)) return false;
          const min = minutosDesde(a.horaInicio);
          return min >= 0 && min <= TOLERANCIA_MIN;
        });
        if (personales.length) {
          for (const a of personales) marcarSonadoHoy(`personal-${a.id}`, fechaISO);
          const a = personales[0];
          await avisar({
            id: a.id,
            internalKey: `personal-${a.id}-${fechaISO}`,
            titulo: "Tu horario",
            cuerpo: `${a12h(a.horaInicio)}${a.horaFin ? ` – ${a12h(a.horaFin)}` : ""} · ${personales.map((x) => x.titulo).join(" · ")}`,
            tipo: "horario",
            textoVoz: `Es hora de ${a.titulo}`,
            silent: alarmaHorarioEnabled,
            alarma: { hora: a12h(a.horaInicio), horaFin: a.horaFin ? a12h(a.horaFin) : "", actividades: personales.map((x) => x.titulo) },
          });
          return;
        }
        // 2) Horario del almacén (compartido, sistema anterior): solo la empresa del dueño y nunca el técnico
        if (esTecnicoRef.current) return;
        const matches = checkHorario();
        if (matches.length === 0) return;
        // Se marca enseguida (solo en este equipo): cada actividad avisa una vez por día y por equipo
        for (const h of matches) marcarHorarioDisparado(h.id, fechaISO);

        // Pirwa se abrió mucho después de la hora: no suena a destiempo, solo queda en el historial
        const aTiempo = matches.filter((h) => minutosDesde(h.horaInicio) <= TOLERANCIA_MIN);
        for (const h of matches.filter((x) => !aTiempo.includes(x))) {
          addNotificacion("Horario", `${a12h(h.horaInicio)} · ${h.actividad} (ya había empezado)`, "horario");
        }
        if (aTiempo.length === 0) return;

        for (const h of aTiempo) addNotificacion("Horario", `${a12h(h.horaInicio)} · ${h.actividad}`, "horario");
        const h = aTiempo[0];
        // El aviso en pantalla sale SIEMPRE, aunque el navegador no deje sonar (entonces muestra "Activar")
        await avisar({
          id: h.id,
          internalKey: `hor-${h.id}-${fechaISO}`,
          titulo: "Horario del almacén",
          cuerpo: `${a12h(h.horaInicio)} – ${a12h(h.horaFin)} · ${aTiempo.map((x) => x.actividad).join(" · ")}`,
          tipo: "horario",
          textoVoz: `Es hora de ${h.actividad}`,
          viewDestino: "horario",
          silent: alarmaHorarioEnabled,
          alarma: { hora: a12h(h.horaInicio), horaFin: a12h(h.horaFin), actividades: aTiempo.map((x) => x.actividad) },
        });
      } finally {
        running = false;
      }
    };
    check();
    const id = setInterval(() => { void check(); }, 30000);

    // Web Worker: corre en su propio thread, NO es throttleado por el navegador
    // en pestañas en segundo plano. Tickea cada 5s y dispara el check en el hilo principal.
    let worker: Worker | null = null;
    try {
      const workerCode = `
        let timer = null;
        self.onmessage = function(e) {
          if (e.data.type === 'start') {
            if (timer) clearInterval(timer);
            timer = setInterval(function() { self.postMessage({ type: 'tick' }); }, e.data.interval || 5000);
          } else if (e.data.type === 'stop') {
            if (timer) { clearInterval(timer); timer = null; }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: "application/javascript" });
      worker = new Worker(URL.createObjectURL(blob));
      worker.onmessage = (e) => {
        if (e.data && e.data.type === "tick") void check();
      };
      worker.postMessage({ type: "start", interval: 5000 });
    } catch {
      // Worker no soportado — el setInterval de respaldo igual corre
    }

    // Al volver a la pestaña (desde background), check inmediato para no esperar al próximo tick
    const onVis = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      clearInterval(id);
      if (worker) {
        try {
          worker.postMessage({ type: "stop" });
          worker.terminate();
        } catch {}
      }
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pirwa-probar-alarma", probar);
    };
  }, [checkHorario, marcarHorarioDisparado, addNotificacion, dispararFull, alarmaHorarioEnabled]);

  // Auto-dismiss después de 15 segundos
  const autoCierra = !!fullNotif && fullNotif.tipo !== "horario";
  useEffect(() => {
    if (!autoCierra) return;
    const id = setTimeout(() => {
      setFullNotif(null);
    }, AUTO_DISMISS_MS);
    return () => clearTimeout(id);
  }, [autoCierra, fullNotif?.internalKey]);

  // Auto-dismiss después de 8 segundos (solo para toasts pequeños)
  useEffect(() => {
    const noLeidas = notificaciones.filter(
      (n) => !n.leida && n.tipo !== "recordatorio" && n.tipo !== "horario"
    );
    if (noLeidas.length === 0) return;
    const id = setTimeout(() => {
      noLeidas.forEach((n) => markNotificacionLeida(n.id));
    }, 8000);
    return () => clearTimeout(id);
  }, [notificaciones, markNotificacionLeida]);

  // Solo mostrar toasts pequeños para tipos no full-screen (máximo 3)
  const visibles = notificaciones
    .filter((n) => !n.leida && n.tipo !== "recordatorio" && n.tipo !== "horario")
    .slice(0, 3);

  const tipoConfig = {
    recordatorio: { icon: BellRing, color: "bg-primary text-primary-foreground", badge: "Recordatorio" },
    horario: { icon: Calendar, color: "bg-primary text-primary-foreground", badge: "Horario" },
    stock: { icon: AlertTriangle, color: "bg-amber-500 text-white", badge: "Stock" },
    alerta: { icon: AlertTriangle, color: "bg-rose-500 text-white", badge: "Alerta" },
    info: { icon: Info, color: "bg-cyan-600 text-white", badge: "Info" },
  };

  return (
    <>
      {/* Toast pequeños (no recordatorios ni horarios — esos van full-screen) */}
      <div className="pointer-events-none fixed right-4 top-16 z-[100] flex flex-col gap-2 sm:right-6">
        {visibles.map((n, idx) => {
          const cfg = tipoConfig[n.tipo] || tipoConfig.info;
          const Icon = cfg.icon;
          const delay = idx * 80;
          return (
            <div
              key={n.id}
              className="pointer-events-auto anim-iphone-notification"
              style={{ animationDelay: `${delay}ms` }}
            >
              <div className="flex w-[320px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-2xl bg-card shadow-sm/95 p-3 shadow-2xl backdrop-blur-xl">
                <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-lg", cfg.color)}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{cfg.badge}</span>
                    <span className="text-[9px] text-muted-foreground">· ahora</span>
                  </div>
                  <p className="mt-0.5 text-[13px] font-bold text-foreground">{n.titulo}</p>
                  <p className="text-[12px] leading-snug text-muted-foreground">{n.cuerpo}</p>
                </div>
                <button
                  onClick={() => markNotificacionLeida(n.id)}
                  className="press shrink-0 rounded-lg p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ───── Alarma del horario ───── */}
      {fullNotif?.tipo === "horario" && fullNotif.alarma && (
        <AlarmaHorario
          key={fullNotif.internalKey}
          datos={fullNotif.alarma}
          onDetener={cerrarFull}
          onActivarSonido={activarSonido}
        />
      )}

      {/* ───── Notificación full-screen estilo iPhone (z-[200]) — recordatorios ───── */}
      {fullNotif && !(fullNotif.tipo === "horario" && fullNotif.alarma) && (
        <div
          className="fixed inset-0 z-[200] flex items-start justify-center px-4 pt-[max(env(safe-area-inset-top,0px),1rem)] sm:pt-16"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="notif-fullscreen-title"
        >
          {/* Fondo blur con oscurecido */}
          <button
            aria-label="Cerrar notificación"
            onClick={cerrarFull}
            className="absolute inset-0 bg-black/50 backdrop-blur-md anim-fade-in"
            tabIndex={-1}
          />

          {/* Tarjeta iOS muy redondeada */}
          <div
            className="pointer-events-auto relative w-full max-w-sm anim-ios-slide-down"
          >
            <div className="overflow-hidden rounded-3xl border border-border bg-card/95 shadow-2xl backdrop-blur-2xl">
              {/* Header: app icono + nombre + hora */}
              <div className="flex items-center gap-3 px-4 pt-4 pb-2">
                <PirwaIcono className="h-11 w-11 rounded-2xl shadow-md" />
                <div className="flex flex-col leading-tight">
                  <span className="text-[13px] font-bold text-foreground">{fullNotif.tipo === "horario" ? "Pirwa" : "Alana"}</span>
                  <span className="text-[10px] text-muted-foreground">ahora</span>
                </div>
                <div className="ml-auto flex items-center gap-1">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                      fullNotif.tipo === "horario"
                        ? "bg-primary/15 text-primary"
                        : "bg-primary/15 text-primary"
                    )}
                  >
                    {fullNotif.tipo === "horario" ? "Horario" : "Recordatorio"}
                  </span>
                </div>
              </div>

              {/* Cuerpo */}
              <div className="px-4 pb-3">
                <p className="text-[16px] font-bold leading-tight text-foreground">
                  {fullNotif.titulo}
                </p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                  {fullNotif.cuerpo}
                </p>
                {fullNotif.sinSonido && (
                  <button
                    type="button"
                    onClick={activarSonido}
                    className="press mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 text-[13px] font-semibold text-primary transition-colors hover:bg-primary/15"
                  >
                    <Volume2 className="h-4 w-4" /> Activar sonido
                  </button>
                )}
              </div>

              {/* Botones */}
              <div className="grid grid-cols-2 gap-2 border-t border-border bg-card/50 px-4 py-3">
                <button
                  onClick={cerrarFull}
                  className="press flex h-10 items-center justify-center rounded-2xl border border-border bg-muted/40 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted"
                >
                  Cerrar
                </button>
                <button
                  onClick={verFull}
                  className="press flex h-10 items-center justify-center gap-1.5 rounded-2xl bg-primary text-[13px] font-semibold text-primary-foreground shadow-md transition-all hover:brightness-105"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Ver
                </button>
              </div>
            </div>

            {/* Indicador de auto-cierre (barra de progreso) */}
            {autoCierra && <div className="mx-auto mt-2 h-0.5 w-24 overflow-hidden rounded-full bg-border/40">
              <div
                className="h-full bg-primary/60"
                style={{
                  animation: `lem-progress-shrink ${AUTO_DISMISS_MS}ms linear forwards`,
                }}
              />
            </div>}
          </div>
        </div>
      )}
    </>
  );
}
