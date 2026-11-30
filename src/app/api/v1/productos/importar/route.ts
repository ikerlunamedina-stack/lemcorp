// /api/v1/productos/importar — alta / actualización masiva del catálogo por SKU (ADMIN o SUPERVISOR)
//  POST { filas: [{ sku, nombre, udm?, categoria?, precio?, requiereSerie?, stockMin?, propiedad? }] }
//  → { creados, actualizados, errores: [{ fila, sku, error }] }   (no borra nada)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { importarProductos } from "@/lib/server/productos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fila = z.object({
  sku: z.string().max(40),
  nombre: z.string().max(200),
  udm: z.string().max(20).optional(),
  categoria: z.string().max(60).optional(),
  precio: z.number().nonnegative().optional(),
  requiereSerie: z.boolean().optional(),
  propiedad: z.enum(["PROPIO", "CONSIGNADO"]).optional(),
  stockMin: z.number().int().nonnegative().optional(),
});

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const { filas } = await leerCuerpo(req, z.object({ filas: z.array(fila).min(1).max(1000) }));
    return Response.json({ ok: true, ...(await importarProductos(u.empresaId, filas)) });
  } catch (e) {
    return respuestaError(e);
  }
}
