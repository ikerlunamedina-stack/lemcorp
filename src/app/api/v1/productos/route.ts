// /api/v1/productos — catálogo de la empresa del usuario
//  GET   [?conStock=1 → con stock total por producto]                        (cualquier rol)
//  POST  { sku, nombre, udm?, categoria?, precio?, requiereSerie?, propiedad?, stockMin? } (ADMIN o SUPERVISOR)
//  PATCH { id, nombre?, udm?, categoria?, precio?, requiereSerie?, propiedad?, stockMin?, activo? } (ADMIN o SUPERVISOR)
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { crearProducto, listarProductos, respuestaError } from "@/lib/server/inventario";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { actualizarProducto, listarCatalogo } from "@/lib/server/productos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  sku: z.string().min(1).max(40),
  nombre: z.string().min(1).max(200),
  udm: z.string().max(20).optional(),
  categoria: z.string().max(60).optional(),
  precio: z.number().nonnegative().optional(),
  requiereSerie: z.boolean().optional(),
  propiedad: z.enum(["PROPIO", "CONSIGNADO"]).optional(),
  stockMin: z.number().int().nonnegative().optional(),
});

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const conStock = new URL(req.url).searchParams.get("conStock") === "1";
    return Response.json({ ok: true, productos: conStock ? await listarCatalogo(u.empresaId) : await listarProductos(u.empresaId) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const creado = await crearProducto({ ...(await leerCuerpo(req, schema)), empresaId: u.empresaId });
    await registrar(u, "Creó", "Producto", { id: creado.id, ref: `${creado.sku} · ${creado.nombre}` });
    return Response.json({ ok: true, creado }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

const patchSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().min(1).max(200).optional(),
  udm: z.string().max(20).nullable().optional(),
  categoria: z.string().max(60).nullable().optional(),
  precio: z.number().nonnegative().nullable().optional(),
  requiereSerie: z.boolean().optional(),
  propiedad: z.enum(["PROPIO", "CONSIGNADO"]).optional(),
  stockMin: z.number().int().nonnegative().nullable().optional(),
  activo: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const { id, ...d } = await leerCuerpo(req, patchSchema);
    const producto = await actualizarProducto(u.empresaId, id, d);
    await registrar(u, d.activo === false ? "Desactivó" : d.activo === true ? "Activó" : "Cambió", "Producto", { id, ref: `${producto.sku} · ${producto.nombre}`, detalle: Object.keys(d).join(", ") });
    return Response.json({ ok: true, producto });
  } catch (e) {
    return respuestaError(e);
  }
}
