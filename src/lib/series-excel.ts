// Lectura de series y MAC pegadas desde el Excel del operador (o escaneadas con pistola).
// Sirve en cliente y servidor (sin dependencias).

const SEP_CELDAS = /\t|;|,/;
const ES_MAC = /^([0-9A-F]{2}[:\-.]?){5}[0-9A-F]{2}$/i;

/** MAC en formato AA:BB:CC:DD:EE:FF (acepta con o sin separadores). null si no es una MAC válida. */
export function normalizarMac(s: string | null | undefined): string | null {
  const hex = (s ?? "").replace(/[\s:\-.]/g, "").toUpperCase();
  if (!/^[0-9A-F]{12}$/.test(hex)) return null;
  return hex.match(/.{2}/g)!.join(":");
}

const limpiar = (s: string) => s.trim().replace(/^"(.*)"$/, "$1").trim();

type Campo = "serie" | "mac" | "cmMac" | "mtaMac" | "ua";

/** Qué columna es cada dato, mirando los títulos (SERIE, S/N, MAC, CM MAC, MTA MAC, UA…). */
function columnasDeCabecera(celdas: string[]): Partial<Record<Campo, number>> | null {
  const c: Partial<Record<Campo, number>> = {};
  celdas.forEach((t, i) => {
    const n = t.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!n) return;
    if (c.cmMac === undefined && /^CM(MAC)?$|CMMAC/.test(n)) c.cmMac = i;
    else if (c.mtaMac === undefined && /MTA/.test(n)) c.mtaMac = i;
    else if (c.mac === undefined && /MAC/.test(n)) c.mac = i;
    else if (c.serie === undefined && /SERIE|SERIAL|^SN$|^NS$|NUMERODESERIE/.test(n)) c.serie = i;
    else if (c.ua === undefined && /^UA$/.test(n)) c.ua = i;
  });
  return c.serie !== undefined || c.mac !== undefined ? c : null;
}

/** Filas con serie y, si las hay, MAC / CM MAC / MTA MAC / UA. Sin títulos: Serie · MAC · CM MAC · MTA MAC. */
export function leerTablaEquipos(texto: string) {
  const lineas = texto.replace(/\r/g, "").split("\n").map((l) => l.split(SEP_CELDAS).map(limpiar)).filter((c) => c.some(Boolean));
  if (!lineas.length) return { filas: [] as { serie: string; mac?: string; cmMac?: string; mtaMac?: string; ua?: string }[], conCabecera: false };
  const cab = columnasDeCabecera(lineas[0]);
  const col = cab ?? { serie: 0, mac: 1, cmMac: 2, mtaMac: 3 };
  const datos = cab ? lineas.slice(1) : lineas;
  const v = (celdas: string[], i?: number) => (i === undefined ? undefined : celdas[i] || undefined);
  const filas = datos
    .map((c) => ({ serie: (v(c, col.serie) ?? "").toUpperCase(), mac: v(c, col.mac), cmMac: v(c, col.cmMac), mtaMac: v(c, col.mtaMac), ua: v(c, col.ua) }))
    .filter((f) => f.serie);
  return { filas, conCabecera: !!cab };
}

/**
 * Series de un texto pegado: una por línea (pistola), varias separadas por espacios, o filas del Excel del operador
 * (se toma solo la columna de la serie y se ignoran la MAC y demás columnas). Las MAC sueltas nunca cuentan como serie.
 */
export function extraerSeries(texto: string): string[] {
  const lineas = texto.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const tabla = lineas.some((l) => SEP_CELDAS.test(l));
  const lista = tabla
    ? leerTablaEquipos(texto).filas.map((f) => f.serie)
    : lineas.flatMap((l) => l.split(/\s+/));
  return lista.map((s) => s.trim().toUpperCase()).filter((s) => s && !ES_MAC.test(s) && !/^(SERIE|SERIAL|S\/N|SN|MAC)$/.test(s));
}
