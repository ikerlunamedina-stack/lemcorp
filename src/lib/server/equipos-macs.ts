// Completar MAC / CM MAC / MTA MAC / UA de equipos que ya están en Pirwa, desde el Excel del operador.
// Solo rellena o corrige esos datos (nunca mueve stock ni crea equipos). Con `guardar = false` solo revisa.
import { db } from "@/lib/db";
import { normalizarMac } from "@/lib/series-excel";

export interface FilaMac { serie: string; mac?: string; cmMac?: string; mtaMac?: string; ua?: string }
export type EstadoFilaMac = "actualiza" | "sin_cambios" | "no_existe" | "mac_invalida" | "mac_repetida" | "serie_repetida";

const CAMPOS = ["mac", "cmMac", "mtaMac"] as const;

export async function completarMacs(empresaId: string, filas: FilaMac[], guardar: boolean) {
  const series = [...new Set(filas.map((f) => f.serie.trim().toUpperCase()).filter(Boolean))];
  const equipos = await db.equipo.findMany({
    where: { empresaId, serie: { in: series } },
    select: { id: true, serie: true, mac: true, cmMac: true, mtaMac: true, ua: true },
  });
  const porSerie = new Map(equipos.map((e) => [e.serie, e]));

  // MAC que ya usa OTRO equipo (para no duplicar)
  const macsNuevas = filas.flatMap((f) => CAMPOS.map((c) => normalizarMac(f[c])).filter(Boolean) as string[]);
  const usadas = new Map<string, string>();
  if (macsNuevas.length) {
    const otros = await db.equipo.findMany({
      where: { empresaId, OR: CAMPOS.map((c) => ({ [c]: { in: macsNuevas } })) },
      select: { serie: true, mac: true, cmMac: true, mtaMac: true },
    });
    for (const o of otros) for (const c of CAMPOS) if (o[c]) usadas.set(o[c]!, o.serie);
  }

  const vistas = new Set<string>();
  const macsEnCarga = new Map<string, string>();
  const cambios: { id: string; data: Partial<Record<(typeof CAMPOS)[number] | "ua", string>> }[] = [];
  const resultados = filas.map((f) => {
    const serie = f.serie.trim().toUpperCase();
    const base = { serie, mac: f.mac ?? null, cmMac: f.cmMac ?? null, mtaMac: f.mtaMac ?? null };
    if (vistas.has(serie)) return { ...base, estado: "serie_repetida" as EstadoFilaMac, detalle: "La serie se repite en la carga" };
    vistas.add(serie);
    const eq = porSerie.get(serie);
    if (!eq) return { ...base, estado: "no_existe" as EstadoFilaMac, detalle: "Esta serie no está en Pirwa (regístrala primero con una recepción)" };

    const data: Partial<Record<(typeof CAMPOS)[number] | "ua", string>> = {};
    for (const c of CAMPOS) {
      if (!f[c]) continue;
      const m = normalizarMac(f[c]);
      if (!m) return { ...base, estado: "mac_invalida" as EstadoFilaMac, detalle: `${c === "mac" ? "MAC" : c === "cmMac" ? "CM MAC" : "MTA MAC"} no válida: ${f[c]}` };
      const otro = usadas.get(m);
      if (otro && otro !== serie) return { ...base, estado: "mac_repetida" as EstadoFilaMac, detalle: `La MAC ${m} ya es de la serie ${otro}` };
      const enCarga = macsEnCarga.get(m);
      if (enCarga && enCarga !== serie) return { ...base, estado: "mac_repetida" as EstadoFilaMac, detalle: `La MAC ${m} se repite con la serie ${enCarga}` };
      macsEnCarga.set(m, serie);
      if (eq[c] !== m) data[c] = m;
    }
    if (f.ua?.trim() && eq.ua !== f.ua.trim()) data.ua = f.ua.trim().slice(0, 80);
    if (!Object.keys(data).length) return { ...base, estado: "sin_cambios" as EstadoFilaMac, detalle: "Ya tenía estos datos" };
    cambios.push({ id: eq.id, data });
    return { ...base, estado: "actualiza" as EstadoFilaMac, detalle: Object.keys(data).map((k) => (k === "mac" ? "MAC" : k === "cmMac" ? "CM MAC" : k === "mtaMac" ? "MTA MAC" : "UA")).join(", ") };
  });

  if (guardar && cambios.length) {
    for (let i = 0; i < cambios.length; i += 300) {
      await db.$transaction(cambios.slice(i, i + 300).map((c) => db.equipo.update({ where: { id: c.id }, data: c.data })));
    }
  }
  return { resultados, actualizados: guardar ? cambios.length : 0, porActualizar: cambios.length };
}
