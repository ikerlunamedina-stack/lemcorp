// /api/v1/productos/importar — alta / actualización masiva del catálogo por SKU (ADMIN o SUPERVISOR)
//  POST { filas: [{ sku, nombre, udm?, categoria?, precio?, requiereSerie?, stockMin?, propiedad? }] }
//  → { creados, actualizados, errores: [{ fila, sku, error }] }   (no borra nada)
import { registrar } from "@/lib/server/auditoria";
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
    const r = await importarProductos(u.empresaId, filas);
    await registrar(u, "Importó desde Excel", "Producto", { detalle: `${filas.length} fila(s)` });
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return respuestaError(e);
  }
}
