// DNI del técnico (o carné de extranjería): se guarda sin espacios, puntos ni guiones.
// Sirve para reconocer al técnico en la carga de SOT escribiendo solo su DNI.

/** Quita espacios, puntos y guiones y pasa a mayúsculas. "" si viene vacío. */
export function limpiarDni(s: string | null | undefined): string {
  return (s ?? "").replace(/[\s.\-]/g, "").toUpperCase();
}

/** DNI peruano (8 dígitos) o carné de extranjería / pasaporte (9 a 12 letras o dígitos). */
export function dniValido(s: string): boolean {
  return /^\d{8}$/.test(s) || /^[A-Z0-9]{9,12}$/.test(s);
}
