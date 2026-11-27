// /api/v1/productos — catálogo de la empresa del usuario
//  GET                                                                       (cualquier rol)
//  POST { sku, nombre, udm?, categoria?, precio?, requiereSerie?, stockMin? } (ADMIN o SUPERVISOR)
import { z } from "zod";
import { crearProducto, listarProductos, respuestaError } from "@/lib/server/inventario";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  sku: z.string().min(1).max(40),
  nombre: z.string().min(1).max(200),
  udm: z.string().max(20).optional(),
  categoria: z.string().max(60).optional(),
  precio: z.number().nonnegative().optional(),
  requiereSerie: z.boolean().optional(),
  stockMin: z.number().int().nonnegative().optional(),
});

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, productos: await listarProductos(u.empresaId) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const creado = await crearProducto({ ...(await leerCuerpo(req, schema)), empresaId: u.empresaId });
    return Response.json({ ok: true, creado }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
