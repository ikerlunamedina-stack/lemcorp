// Alarma de horario — reproduce el ringtone MP3 cuando empieza una actividad.
// Usa un único <audio> cacheado para evitar crear elementos nuevos en cada disparo.

let audioCache: HTMLAudioElement | null = null;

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
    const p = a.play();
    if (p && typeof p.catch === "function") {
      // Autoplay bloqueado o interrumpido — capturar silenciosamente
      p.catch(() => {});
    }
  } catch {
    // noop
  }
}
