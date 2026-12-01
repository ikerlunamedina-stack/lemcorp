// /api/v1/roles — roles a medida de la empresa (solo ADMIN; ver src/lib/server/roles.ts)
//  GET                                         → { roles } (con cuántos usuarios activos tiene cada uno)
//  POST   { nombre, descripcion?, base, modulos[] } → { rol }
//  PATCH  { id, ...campos }                    → { rol }   (si cambia el rol base, cambian sus usuarios)
//  DELETE ?id=…                                → solo si nadie activo lo tiene
import { z } from "zod";
import { leerCuerpo, paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { actualizarRol, crearRol, eliminarRol, listarRoles } from "@/lib/server/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const campos = {
  nombre: z.string().max(120),
  descripcion: z.string().max(400).nullable().optional(),
  base: z.enum(["SUPERVISOR", "ALMACENERO", "CONSULTA"]),
  modulos: z.array(z.string().max(40)).max(40),
};

export async function GET() {
  try {
    const u = await requerirUsuario("ADMIN");
    return Response.json({ ok: true, roles: await listarRoles(u) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    return Response.json({ ok: true, rol: await crearRol(u, await leerCuerpo(req, z.object(campos))) }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    const { id, ...d } = await leerCuerpo(req, z.object({ id: z.string().min(1).max(80) }).extend(z.object(campos).partial().shape));
    return Response.json({ ok: true, rol: await actualizarRol(u, id, d) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    await eliminarRol(u, paramObligatorio(req, "id"));
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
