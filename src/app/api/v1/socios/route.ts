// /api/v1/socios — clientes, proveedores y transportistas de la empresa
//  GET   ?categoria=CLIENTE|PROVEEDOR|TRANSPORTISTA       (cualquier rol)
//  POST  { nombre, ruc?, razonSocial?, categoria, email?, telefono? }   (ADMIN o SUPERVISOR)
//  PATCH { id, ...campos, activo? }                                    (ADMIN o SUPERVISOR)
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { actualizarSocio, crearSocio, listarSocios } from "@/lib/server/socios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const categoria = z.enum(["CLIENTE", "PROVEEDOR", "TRANSPORTISTA"]);
const campos = {
  ruc: z.string().max(20).optional(),
  razonSocial: z.string().max(200).optional(),
  email: z.string().max(160).optional(),
  telefono: z.string().max(30).optional(),
};

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const c = new URL(req.url).searchParams.get("categoria");
    const r = c ? categoria.safeParse(c) : null;
    if (r && !r.success) throw new ErrorNegocio("Categoría no válida");
    return Response.json({ ok: true, socios: await listarSocios(u.empresaId, r?.data) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const d = await leerCuerpo(req, z.object({ nombre: z.string().min(1).max(160), categoria, ...campos }));
    const socio = await crearSocio(u.empresaId, d);
    await registrar(u, "Creó", "Socio", { id: socio.id, ref: socio.nombre, detalle: d.categoria });
    return Response.json({ ok: true, socio }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const { id, ...d } = await leerCuerpo(req, z.object({ id: z.string().min(1), nombre: z.string().max(160).optional(), categoria: categoria.optional(), activo: z.boolean().optional(), ...campos }));
    const socio = await actualizarSocio(u.empresaId, id, d);
    await registrar(u, d.activo === false ? "Desactivó" : "Cambió", "Socio", { id, ref: socio.nombre });
    return Response.json({ ok: true, socio });
  } catch (e) {
    return respuestaError(e);
  }
}
