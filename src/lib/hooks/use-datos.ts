"use client";
// Lectura de datos de la API con memoria corta en el navegador:
// al volver a una pantalla ya visitada se pinta AL INSTANTE con lo último que se vio
// y, a la vez, se piden los datos frescos por detrás (se reemplazan sin parpadeo).
// La memoria vive solo mientras la pestaña está abierta (no se guarda nada en disco).
import { useEffect, useState } from "react";

type RespuestaApi = { ok: boolean; error?: string };

const MAX_ENTRADAS = 60;
const memoria = new Map<string, unknown>();

function recordar(url: string, datos: unknown) {
  memoria.delete(url);
  memoria.set(url, datos);
  if (memoria.size > MAX_ENTRADAS) memoria.delete(memoria.keys().next().value as string);
}

/** Borra lo recordado (todo, o las direcciones que empiezan por `prefijo`). */
export function olvidarDatos(prefijo?: string) {
  if (!prefijo) { memoria.clear(); return; }
  for (const k of [...memoria.keys()]) if (k.startsWith(prefijo)) memoria.delete(k);
}

/**
 * `url` null = no pedir nada todavía. Devuelve la respuesta completa de la API ({ ok, ... }).
 * `cargando` solo es verdadero la primera vez (sin nada recordado): ahí se muestra el esqueleto.
 */
export function useDatos<T extends RespuestaApi>(url: string | null) {
  const [estado, setEstado] = useState<{ url: string | null; datos: T | null; error: string | null }>(
    () => ({ url, datos: url ? ((memoria.get(url) as T) ?? null) : null, error: null }),
  );
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!url) return;
    let vivo = true;
    fetch(url, { cache: "no-store" })
      .then((r) => r.json() as Promise<T>)
      .then((j) => {
        if (!j.ok) throw new Error(j.error || "No se pudo cargar");
        recordar(url, j);
        if (vivo) setEstado({ url, datos: j, error: null });
      })
      .catch((e: unknown) => {
        if (vivo) setEstado((s) => ({ url, datos: s.url === url ? s.datos : null, error: String((e as Error)?.message ?? e) }));
      });
    return () => { vivo = false; };
  }, [url, version]);

  // Si cambió la dirección, mientras llega la respuesta se usa lo recordado de la nueva
  const datos = estado.url === url ? estado.datos ?? ((url && memoria.get(url)) as T | undefined) ?? null : ((url && memoria.get(url)) as T | undefined) ?? null;
  const error = estado.url === url ? estado.error : null;
  return { datos, error, cargando: !!url && !datos && !error, recargar: () => setVersion((v) => v + 1) };
}
