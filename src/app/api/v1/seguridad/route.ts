// /api/v1/seguridad — panel de seguridad de la empresa (solo ADMIN; ver src/lib/server/seguridad.ts)
//  GET                                           → resumen, sesiones abiertas, intentos fallidos, cuentas a revisar
//  POST { accion: "cerrar_sesion", sesionId }    → cierra esa sesión
//  POST { accion: "cerrar_todas", usuarioId }    → cierra todas las sesiones de ese usuario
//  POST { accion: "desbloquear", usuarioId }     → quita el bloqueo por intentos fallidos
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { cerrarSesion, cerrarSesionesDe, desbloquear, panelSeguridad } from "@/lib/server/seguridad";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario("ADMIN");
    return Response.json({ ok: true, ...(await panelSeguridad(u)) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    const d = await leerCuerpo(req, z.discriminatedUnion("accion", [
      z.object({ accion: z.literal("cerrar_sesion"), sesionId: z.string().min(1).max(80) }),
      z.object({ accion: z.literal("cerrar_todas"), usuarioId: z.string().min(1).max(80) }),
      z.object({ accion: z.literal("desbloquear"), usuarioId: z.string().min(1).max(80) }),
    ]));
    if (d.accion === "cerrar_sesion") await cerrarSesion(u, d.sesionId);
    else if (d.accion === "cerrar_todas") await cerrarSesionesDe(u, d.usuarioId);
    else await desbloquear(u, d.usuarioId);
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
