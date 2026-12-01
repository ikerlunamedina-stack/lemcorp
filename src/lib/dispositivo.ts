/** "Mozilla/5.0 (Linux; Android 14…) Chrome/…" → "Celular Android · Chrome" (para el panel de Seguridad y los avisos). */
export function dispositivo(ua: string | null | undefined): string {
  if (!ua) return "Desconocido";
  const so = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Celular Android" : "Tablet Android") : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Otro";
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : /bun|node|curl/i.test(ua) ? "Programa" : "Navegador";
  return `${so} · ${nav}`;
}
