import type { z } from "zod";
import { ErrorNegocio } from "@/lib/server/inventario";

/** Lee y valida el cuerpo JSON de la petición. Lanza ErrorNegocio (400) si no es válido. */
/** Tope del cuerpo JSON (una carga masiva de miles de filas cabe holgada; frena envíos gigantes para colgar el servidor) */
export const MAX_BYTES_CUERPO = 5 * 1024 * 1024;

export async function leerCuerpo<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES_CUERPO) throw new ErrorNegocio("Los datos enviados son demasiado grandes (máximo 5 MB)", 413);
  const texto = await req.text().catch(() => "");
  if (texto.length > MAX_BYTES_CUERPO) throw new ErrorNegocio("Los datos enviados son demasiado grandes (máximo 5 MB)", 413);
  let body: unknown = null;
  try { body = texto ? JSON.parse(texto) : null; } catch { body = null; }
  const r = schema.safeParse(body);
  if (!r.success) {
    throw new ErrorNegocio(
      "Datos inválidos: " + r.error.issues.map((i) => `${i.path.join(".") || "cuerpo"}: ${i.message}`).join("; "),
    );
  }
  return r.data;
}

/** Parámetro obligatorio de la query string. */
export function paramObligatorio(req: Request, nombre: string): string {
  const v = new URL(req.url).searchParams.get(nombre);
  if (!v) throw new ErrorNegocio(`Falta el parámetro "${nombre}"`);
  return v;
}
