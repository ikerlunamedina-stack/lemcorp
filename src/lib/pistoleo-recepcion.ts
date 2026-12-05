// Puente entre "Pistolear series" y una nueva Recepción (pedido del dueño: pistoleas, pulsas "Subir al sistema" y la
// recepción se abre con los productos y las series ya puestas; solo confirmas).
// Viaja en el navegador (sessionStorage) porque es el mismo equipo y la misma pestaña. Las MAC/UA leídas se guardan
// aparte (localStorage) y se completan en los equipos cuando esa recepción se valida (antes los equipos no existen).

export interface GrupoPistoleo { productoId: string; nombre: string; series: string[] }
export interface MacPistoleo { serie: string; mac?: string; cmMac?: string; mtaMac?: string; ua?: string }
export interface PaquetePistoleo { creado: number; grupos: GrupoPistoleo[]; macs: MacPistoleo[]; filaIds: string[] }

const CLAVE = "pirwa-pistoleo-recepcion";
const CLAVE_MACS = "pirwa-pistoleo-macs";

export function guardarPaquete(p: PaquetePistoleo) {
  try { sessionStorage.setItem(CLAVE, JSON.stringify(p)); return true; } catch { return false; }
}

export function leerPaquete(): PaquetePistoleo | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(CLAVE) ?? "null") as PaquetePistoleo | null;
    return p && Array.isArray(p.grupos) && p.grupos.length ? p : null;
  } catch { return null; }
}

export function borrarPaquete() {
  try { sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
}

/** MAC/UA que esperan a que su recepción se valide. */
export function macsPendientes(): MacPistoleo[] {
  try { const m = JSON.parse(localStorage.getItem(CLAVE_MACS) ?? "[]"); return Array.isArray(m) ? m : []; } catch { return []; }
}

export function agregarMacsPendientes(nuevas: MacPistoleo[]) {
  if (!nuevas.length) return;
  const porSerie = new Map(macsPendientes().map((m) => [m.serie.toUpperCase(), m]));
  for (const m of nuevas) porSerie.set(m.serie.toUpperCase(), m);
  try { localStorage.setItem(CLAVE_MACS, JSON.stringify([...porSerie.values()].slice(-5000))); } catch { /* sin almacenamiento */ }
}

/** Saca de la lista de pendientes las MAC de estas series y las devuelve. */
export function tomarMacsDe(series: string[]): MacPistoleo[] {
  const buscadas = new Set(series.map((s) => s.toUpperCase()));
  const todas = macsPendientes();
  const tomadas = todas.filter((m) => buscadas.has(m.serie.toUpperCase()));
  if (tomadas.length) {
    try { localStorage.setItem(CLAVE_MACS, JSON.stringify(todas.filter((m) => !buscadas.has(m.serie.toUpperCase())))); } catch { /* sin almacenamiento */ }
  }
  return tomadas;
}
