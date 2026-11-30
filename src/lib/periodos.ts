// Periodos de los reportes (fechas de Lima, AAAA-MM-DD): este mes, mes pasado, últimos 90 días.

/** Fecha de hoy en Lima desplazada `dias`. */
export function diaLima(dias = 0) {
  return new Date(Date.now() + dias * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

export const PERIODOS = [
  { k: "mes", label: "Este mes", rango: () => ({ desde: `${diaLima().slice(0, 8)}01`, hasta: diaLima() }) },
  {
    k: "anterior", label: "Mes pasado",
    rango: () => {
      const [a, m] = diaLima().split("-").map(Number);
      const ini = new Date(Date.UTC(a, m - 2, 1)), fin = new Date(Date.UTC(a, m - 1, 0));
      return { desde: ini.toISOString().slice(0, 10), hasta: fin.toISOString().slice(0, 10) };
    },
  },
  { k: "90", label: "Últimos 90 días", rango: () => ({ desde: diaLima(-89), hasta: diaLima() }) },
] as const;
