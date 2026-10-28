// Alarma de horario — reproduce el ringtone MP3 cuando empieza una actividad.
// Usa un único <audio> cacheado para evitar crear elementos nuevos en cada disparo.

let audioCache: HTMLAudioElement | null = null;
let unlocked = false;

/**
 * Devuelve (y cachea) el elemento <audio> del ringtone de alarma.
 * Se crea perezosamente solo en el navegador.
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
 * Desbloquea el audio en la primera interacción del usuario.
 * Los navegadores bloquean el autoplay de audio hasta que el usuario
 * interactúa con la página (click/touch/keydown). Este handler se dispara
 * una sola vez para "despertar" el elemento <audio> y permitir que
 * posteriores llamadas a play() funcionen incluso sin interacción directa.
 */
function unlockAudio(): void {
  if (unlocked || typeof window === "undefined") return;
  unlocked = true;
  const a = getAudio();
  if (!a) return;
  // Reproduce silenciosamente (muted) para desbloquear el contexto de audio.
  // Una vez que el navegador registra esta reproducción iniciada por gesto,
  // las siguientes play() ya no son bloqueadas por la política de autoplay.
  try {
    a.muted = true;
    const p = a.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        a.pause();
        a.currentTime = 0;
        a.muted = false;
      }).catch(() => {
        a.muted = false;
      });
    } else {
      a.muted = false;
    }
  } catch {
    a.muted = false;
  }
}

if (typeof window !== "undefined") {
  // Registrar listeners de "primera interacción" una sola vez (once: true)
  const opts: AddEventListenerOptions = { once: true, passive: true };
  window.addEventListener("click", unlockAudio, opts);
  window.addEventListener("touchstart", unlockAudio, opts);
  window.addEventListener("keydown", unlockAudio, opts);
  // Algunos navegadores disparan 'pointerdown' antes que 'click'
  window.addEventListener("pointerdown", unlockAudio, opts);
}

/**
 * Reproduce la alarma de horario (ringtone MP3).
 * Resiliente: si el navegador bloquea el autoplay (política de audio),
 * el error se captura silenciosamente y no rompe el flujo de notificaciones.
 *
 * Llamar cuando checkHorario() devuelva actividades que empiezan ahora.
 */
export function playAlarmaHorario(): void {
  const a = getAudio();
  if (!a) return;
  try {
    // Reiniciar desde el inicio si ya estaba reproduciéndose
    a.currentTime = 0;
    a.muted = false;
    const p = a.play();
    if (p && typeof p.catch === "function") {
      // Autoplay bloqueado o interrumpido — capturar silenciosamente
      p.catch(() => {});
    }
  } catch {
    // noop
  }
}
