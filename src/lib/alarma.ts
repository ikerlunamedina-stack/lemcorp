// Alarma de horario — reproduce el ringtone MP3 cuando empieza una actividad.
// Usa un único <audio> cacheado. Incluye desbloqueo robusto del contexto de audio
// (AudioContext.resume() + Media Session API) para que la alarma suene incluso
// en pestañas en segundo plano, como YouTube/Spotify.

let audioCache: HTMLAudioElement | null = null;
let audioCtxCache: AudioContext | null = null;
let unlocked = false;
const unlockListeners = new Set<() => void>();

/** Estado de desbloqueo del audio (para mostrar banner "Activar alarma"). */
export function isAudioUnlocked(): boolean {
  return unlocked;
}

/** Suscribirse a cambios de estado del unlock (para ocultar el banner). */
export function onAudioUnlock(cb: () => void): () => void {
  unlockListeners.add(cb);
  return () => unlockListeners.delete(cb);
}

function notifyUnlocked() {
  unlocked = true;
  unlockListeners.forEach((cb) => {
    try { cb(); } catch {}
  });
}

/**
 * Devuelve (y cachea) el elemento <audio> del ringtone.
 */
function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (audioCache) return audioCache;
  try {
    const a = new Audio("/alarma-horario.mp3");
    a.preload = "auto";
    a.volume = 1;
    audioCache = a;
    return a;
  } catch {
    return null;
  }
}

/**
 * Devuelve (y cachea) un AudioContext para desbloqueo robusto.
 */
function getAudioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtxCache) return audioCtxCache;
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtxCache = new Ctor();
    return audioCtxCache;
  } catch {
    return null;
  }
}

/**
 * Desbloquea el audio del navegador. Debe llamarse desde un gesture del usuario
 * (click/touch/keydown). Ejecuta:
 *  1. AudioContext.resume() — desbloquea el Web Audio API
 *  2. Reproduce el <audio> muted brevemente — desbloquea HTMLAudioElement
 *  3. Registra Media Session API — el navegador trata la app como reproductor
 *     (como YouTube/Spotify), permitiendo audio en background tabs.
 */
export function unlockAudioManually(): void {
  if (typeof window === "undefined") return;
  // 1. AudioContext.resume()
  const ctx = getAudioCtx();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  // 2. Reproducir <audio> muted para desbloquear HTMLAudioElement
  const a = getAudio();
  if (a) {
    try {
      a.muted = true;
      a.currentTime = 0;
      const p = a.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          a.pause();
          a.currentTime = 0;
          a.muted = false;
        }).catch(() => { a.muted = false; });
      } else {
        a.muted = false;
      }
    } catch {
      a.muted = false;
    }
  }
  // 3. Media Session API — registra la app como reproductor multimedia
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: "Alarma de horario — Pirwa",
        artist: "Pirwa",
        album: "Horario del almacén",
      });
    } catch {}
  }
  notifyUnlocked();
}

/** Listener automático: desbloquea en la primera interacción del usuario. */
function autoUnlock(): void {
  if (unlocked || typeof window === "undefined") return;
  unlockAudioManually();
}

if (typeof window !== "undefined") {
  const opts: AddEventListenerOptions = { once: true, passive: true };
  window.addEventListener("click", autoUnlock, opts);
  window.addEventListener("touchstart", autoUnlock, opts);
  window.addEventListener("keydown", autoUnlock, opts);
  window.addEventListener("pointerdown", autoUnlock, opts);
}

let corteAlarma: ReturnType<typeof setTimeout> | null = null;

/** Cuánto suena la alarma del horario si nadie la detiene (el tono dura ~7 s y se repite). */
export const DURACION_ALARMA_MS = 60_000;

/**
 * Intenta sonar la alarma, sin reintentos: el tono se repite hasta `duracionMs` o hasta detenerAlarma().
 * true si sonó, false si el navegador lo bloqueó (nadie hizo clic en la página desde que se abrió).
 * Así el aviso en pantalla no espera al sonido.
 */
export function sonarAlarmaUnaVez(duracionMs = DURACION_ALARMA_MS): Promise<boolean> {
  const a = getAudio();
  if (!a) return Promise.resolve(false);
  const ctx = getAudioCtx();
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  const empezar = () => {
    notifyUnlocked();
    if (corteAlarma) clearTimeout(corteAlarma);
    corteAlarma = duracionMs > 0 ? setTimeout(detenerAlarma, duracionMs) : null;
    return true;
  };
  try {
    a.loop = duracionMs > 0;
    a.currentTime = 0;
    a.muted = false;
    const p = a.play();
    if (!p || typeof p.then !== "function") return Promise.resolve(empezar());
    return p.then(empezar).catch(() => { a.loop = false; return false; });
  } catch {
    a.loop = false;
    return Promise.resolve(false);
  }
}

/** ¿Está sonando la alarma ahora mismo? */
export function alarmaSonando(): boolean {
  return !!audioCache && !audioCache.paused;
}

/** Detiene la alarma si está sonando (al cerrar el aviso o al cumplirse su duración). */
export function detenerAlarma(): void {
  if (corteAlarma) { clearTimeout(corteAlarma); corteAlarma = null; }
  const a = audioCache;
  if (!a) return;
  try { a.loop = false; a.pause(); a.currentTime = 0; } catch { /* nada que detener */ }
}

/**
 * Reproduce la alarma de horario (ringtone MP3).
 * Devuelve una Promise que resuelve `true` si el sonido se reprodujo,
 * o `false` si el navegador bloqueó el autoplay.
 * Reintenta cada 1s por hasta 20s hasta que el usuario interactúe.
 */
export function playAlarmaHorario(): Promise<boolean> {
  return new Promise((resolve) => {
    const a = getAudio();
    if (!a) {
      resolve(false);
      return;
    }
    // Asegurar que el AudioContext esté resumido (por si acaso)
    const ctx = getAudioCtx();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    let attempts = 0;
    const maxAttempts = 20;
    const tryPlay = () => {
      attempts++;
      try {
        a.currentTime = 0;
        a.muted = false;
        const p = a.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            notifyUnlocked();
            resolve(true);
          }).catch(() => {
            if (attempts < maxAttempts) {
              setTimeout(tryPlay, 1000);
            } else {
              resolve(false);
            }
          });
        } else {
          notifyUnlocked();
          resolve(true);
        }
      } catch {
        if (attempts < maxAttempts) {
          setTimeout(tryPlay, 1000);
        } else {
          resolve(false);
        }
      }
    };
    tryPlay();
  });
}
