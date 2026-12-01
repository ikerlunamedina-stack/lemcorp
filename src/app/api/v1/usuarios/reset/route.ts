// POST /api/v1/usuarios/reset { id, enviarCorreo? } — solo ADMIN: nueva contraseña temporal + cierra sus sesiones.
// Con enviarCorreo y el correo automático configurado, le llega el nuevo acceso a su correo.
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { ASUNTO_INVITACION, mensajeInvitacion } from "@/lib/invitacion";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { correoConfigurado, enviarCorreo } from "@/lib/server/correo";
import { db } from "@/lib/db";
import { respuestaError } from "@/lib/server/inventario";
import { restablecerPassword } from "@/lib/server/usuarios";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const admin = await requerirUsuario("ADMIN");
    const { id, enviarCorreo: enviar } = await leerCuerpo(req, z.object({ id: z.string().min(1), enviarCorreo: z.boolean().optional() }));
    const r = await restablecerPassword(admin, id);
    let correoEnviado = false;
    if (enviar) {
      const u = await db.usuario.findUnique({ where: { id }, select: { nombre: true, usuario: true, email: true } });
      if (u?.email) {
        const texto = mensajeInvitacion({ nombre: u.nombre, empresa: admin.empresaNombre, usuario: u.usuario, email: u.email, password: r.passwordTemporal, url: new URL(req.url).origin, nuevo: false });
        correoEnviado = await enviarCorreo(u.email, ASUNTO_INVITACION, texto);
      }
    }
    const quien = await db.usuario.findUnique({ where: { id }, select: { nombre: true } });
    await registrar(admin, "Generó nuevo acceso", "Usuario", { id, ref: quien?.nombre });
    return Response.json({ ok: true, ...r, correoEnviado, correoConfigurado: correoConfigurado() });
  } catch (e) {
    return respuestaError(e);
  }
}
