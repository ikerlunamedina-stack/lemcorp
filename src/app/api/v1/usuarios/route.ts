// /api/v1/usuarios — solo ADMIN, siempre dentro de su propia empresa.
//  GET                 → lista
//  POST  { nombre, usuario, rol, almacenId?, email? } → crea y devuelve la contraseña temporal (una sola vez)
//  PATCH { id, nombre?, rol?, almacenId?, activo? }
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { actualizarUsuario, crearUsuario, listarUsuarios } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rol = z.enum(["ADMIN", "SUPERVISOR", "ALMACENERO", "CONSULTA", "TECNICO"]);

export async function GET() {
  try {
    const admin = await requerirUsuario("ADMIN");
    return Response.json({ ok: true, usuarios: await listarUsuarios(admin.empresaId) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requerirUsuario("ADMIN");
    const d = await leerCuerpo(req, z.object({
      nombre: z.string().max(120),
      usuario: z.string().max(40),
      rol,
      almacenId: z.string().nullable().optional(),
      email: z.string().email().max(160).optional().or(z.literal("")),
    }));
    return Response.json({ ok: true, ...(await crearUsuario(admin, d)) }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const admin = await requerirUsuario("ADMIN");
    const d = await leerCuerpo(req, z.object({
      id: z.string().min(1),
      nombre: z.string().max(120).optional(),
      rol: rol.optional(),
      almacenId: z.string().nullable().optional(),
      activo: z.boolean().optional(),
    }));
    return Response.json({ ok: true, usuario: await actualizarUsuario(admin, d) });
  } catch (e) {
    return respuestaError(e);
  }
}
