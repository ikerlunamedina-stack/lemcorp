// /api/v1/usuarios — solo ADMIN, siempre dentro de su propia empresa.
//  GET                 → lista (+ si el correo automático está configurado)
//  POST  { nombre, usuario, rol, almacenId?, email?, rolEmpresaId?, enviarCorreo? }
//        → crea, devuelve la contraseña temporal (una sola vez) y, si hay correo y está configurado, envía la invitación
//  PATCH { id, nombre?, rol?, almacenId?, activo?, email?, rolEmpresaId? }
import { z } from "zod";
import { ROL_USUARIO_META } from "@/lib/auth-shared";
import { ASUNTO_INVITACION, mensajeInvitacion } from "@/lib/invitacion";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { correoConfigurado, enviarCorreo } from "@/lib/server/correo";
import { respuestaError } from "@/lib/server/inventario";
import { actualizarUsuario, crearUsuario, listarUsuarios } from "@/lib/server/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rol = z.enum(["ADMIN", "SUPERVISOR", "ALMACENERO", "CONSULTA", "TECNICO"]);
const email = z.string().email().max(160).optional().or(z.literal(""));

export async function GET() {
  try {
    const admin = await requerirUsuario("ADMIN");
    return Response.json({ ok: true, usuarios: await listarUsuarios(admin.empresaId), correoConfigurado: correoConfigurado() });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const admin = await requerirUsuario("ADMIN");
    const { enviarCorreo: enviar, ...d } = await leerCuerpo(req, z.object({
      nombre: z.string().max(120),
      usuario: z.string().max(40),
      rol,
      almacenId: z.string().nullable().optional(),
      email,
      rolEmpresaId: z.string().max(80).nullable().optional(),
      enviarCorreo: z.boolean().optional(),
    }));
    const r = await crearUsuario(admin, d);
    let correoEnviado = false;
    if (enviar && r.usuario.email) {
      const texto = mensajeInvitacion({
        nombre: r.usuario.nombre, empresa: admin.empresaNombre, usuario: r.usuario.usuario, email: r.usuario.email,
        password: r.passwordTemporal, url: new URL(req.url).origin,
        rol: r.usuario.rolEmpresa?.nombre ?? ROL_USUARIO_META[r.usuario.rol as keyof typeof ROL_USUARIO_META]?.label,
      });
      correoEnviado = await enviarCorreo(r.usuario.email, ASUNTO_INVITACION, texto);
    }
    return Response.json({ ok: true, ...r, correoEnviado, correoConfigurado: correoConfigurado() }, { status: 201 });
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
      email: z.string().max(160).nullable().optional(),
      rolEmpresaId: z.string().max(80).nullable().optional(),
    }));
    return Response.json({ ok: true, usuario: await actualizarUsuario(admin, d) });
  } catch (e) {
    return respuestaError(e);
  }
}
