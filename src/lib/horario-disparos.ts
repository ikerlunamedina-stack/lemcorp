// Qué actividades del horario ya sonaron HOY en ESTE equipo.
// Se guarda solo en este navegador (no se sincroniza): así cada computadora o celular suena por su cuenta
// y uno no "apaga" la alarma de los demás. Si el almacenamiento falla, queda en memoria mientras la pestaña esté abierta.
const CLAVE = "pirwa.horario.sonados";
let memoria: Record<string, string> = {};

function leer(): Record<string, string> {
  try {
    const t = localStorage.getItem(CLAVE);
    if (t) memoria = { ...memoria, ...JSON.parse(t) };
  } catch { /* sin almacenamiento: se usa la memoria */ }
  return memoria;
}

export function yaSonoHoy(id: string, fechaISO: string): boolean {
  return leer()[id] === fechaISO;
}

export function marcarSonadoHoy(id: string, fechaISO: string): void {
  // Solo se guardan los de hoy: lo de días anteriores ya no sirve
  const actual = Object.fromEntries(Object.entries(leer()).filter(([, f]) => f === fechaISO));
  memoria = { ...actual, [id]: fechaISO };
  try { localStorage.setItem(CLAVE, JSON.stringify(memoria)); } catch { /* sin almacenamiento */ }
}

/** Fecha local del equipo (YYYY-MM-DD). */
export function fechaLocalISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Minutos que pasaron desde una hora "HH:MM" de hoy (negativo si todavía no llega). */
export function minutosDesde(hora: string, ahora = new Date()): number {
  const [h, m] = hora.split(":").map((x) => parseInt(x, 10));
  return ahora.getHours() * 60 + ahora.getMinutes() - ((h || 0) * 60 + (m || 0));
}
