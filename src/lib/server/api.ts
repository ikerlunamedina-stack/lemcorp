import type { z } from "zod";
import { ErrorNegocio } from "@/lib/server/inventario";

/** Lee y valida el cuerpo JSON de la petición. Lanza ErrorNegocio (400) si no es válido. */
export async function leerCuerpo<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const body = await req.json().catch(() => null);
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
