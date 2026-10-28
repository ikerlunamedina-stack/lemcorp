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
  const opts: AddEventListenerOptions = { once: true, passive: true };
  window.addEventListener("click", unlockAudio, opts);
  window.addEventListener("touchstart", unlockAudio, opts);
  window.addEventListener("keydown", unlockAudio, opts);
  window.addEventListener("pointerdown", unlockAudio, opts);
}

/**
 * Reproduce la alarma de horario (ringtone MP3).
 * Devuelve una Promise que resuelve `true` si el sonido se reprodujo
 * correctamente, o `false` si el navegador bloqueó el autoplay.
 *
 * Si la reproducción es bloqueada, reintenta cada segundo hasta que el
 * usuario interactúe con la página (momento en que el audio se desbloquea).
 */
export function playAlarmaHorario(): Promise<boolean> {
  return new Promise((resolve) => {
    const a = getAudio();
    if (!a) {
      resolve(false);
      return;
    }
    let attempts = 0;
    const maxAttempts = 20; // reintenta por hasta 20s
    const tryPlay = () => {
      attempts++;
      try {
        a.currentTime = 0;
        a.muted = false;
        const p = a.play();
        if (p && typeof p.then === "function") {
          p.then(() => resolve(true)).catch(() => {
            // Autoplay bloqueado — reintentar en 1s (hasta que el usuario interactúe)
            if (attempts < maxAttempts) {
              setTimeout(tryPlay, 1000);
            } else {
              resolve(false);
            }
          });
        } else {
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
