// Normalización de nombres para evitar registros duplicados.
// "Altas lima", "ALTAS LIMA", "Altas  lima." y "Áltas-Lima" → "ALTAS LIMA".
// Se usa tanto en el servidor (restricción única en BD) como en la UI (avisos).

/** Limpia el nombre para mostrar: recorta y colapsa espacios. Conserva mayúsculas/tildes. */
export function limpiarNombre(nombre: string): string {
  return (nombre ?? "").replace(/\s+/g, " ").trim();
}

/** Clave canónica: MAYÚSCULAS, sin tildes, solo letras/números separados por un espacio. */
export function normalizarNombre(nombre: string): string {
  return (nombre ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9Ñ]+/g, " ")
    .trim();
}

/** Nombres sin repetir (sin contar mayúsculas, tildes ni espacios), limpios y en el orden escrito. Descarta los vacíos. */
export function nombresUnicos(lista: string[]): string[] {
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const x of lista) {
    const nombre = limpiarNombre(x);
    const clave = normalizarNombre(nombre);
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(nombre);
  }
  return salida;
}
