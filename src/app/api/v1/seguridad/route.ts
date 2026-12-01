// /api/v1/seguridad — panel de seguridad de la empresa (solo ADMIN; ver src/lib/server/seguridad.ts)
//  GET                                           → resumen, sesiones abiertas, intentos fallidos, cuentas a revisar
//  GET ?vista=registro&dias=7&nivel=alerta       → registro del sistema (EventoSistema; ver src/lib/server/eventos.ts)
//  GET ?vista=integridad                         → verificación de integridad de los datos (src/lib/server/integridad.ts)
//  GET ?vista=respaldo                           → descarga la copia de seguridad de la empresa (JSON; src/lib/server/respaldo.ts)
//  POST { accion: "cerrar_sesion", sesionId }    → cierra esa sesión
//  POST { accion: "cerrar_todas", usuarioId }    → cierra todas las sesiones de ese usuario
//  POST { accion: "desbloquear", usuarioId }     → quita el bloqueo por intentos fallidos
//  POST { accion: "cerrar_empresa" }             → emergencia: cierra las sesiones de todos menos las del administrador
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { verificarIntegridad } from "@/lib/server/integridad";
import { excedeUso } from "@/lib/server/limite-intentos";
import { respaldoEmpresa } from "@/lib/server/respaldo";
import { listarEventos } from "@/lib/server/eventos";
import { cerrarSesion, cerrarSesionesDe, cerrarSesionesEmpresa, desbloquear, panelSeguridad } from "@/lib/server/seguridad";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    const q = new URL(req.url).searchParams;
    if (q.get("vista") === "integridad") return Response.json({ ok: true, ...(await verificarIntegridad(u)) });
    if (q.get("vista") === "respaldo") {
      if (excedeUso(`respaldo:${u.id}`, 3, 3_600_000)) throw new ErrorNegocio("Ya descargaste 3 copias en la última hora. Espera un poco.", 429);
      const copia = await respaldoEmpresa(u);
      const fecha = new Date().toISOString().slice(0, 10);
      return new Response(JSON.stringify(copia), {
        headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="pirwa-copia-${fecha}.json"`, "Cache-Control": "no-store" },
      });
    }
    if (q.get("vista") === "registro") {
      const dias = Number(q.get("dias") ?? 7);
      const nivel = q.get("nivel") ?? "";
      const eventos = await listarEventos(u, { dias: Number.isFinite(dias) && dias > 0 ? Math.min(dias, 365) : undefined, nivel: ["info", "aviso", "alerta", "error"].includes(nivel) ? nivel : undefined });
      return Response.json({ ok: true, eventos, plataforma: !!u.esPlataforma });
    }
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
      z.object({ accion: z.literal("cerrar_empresa") }),
    ]));
    if (d.accion === "cerrar_empresa") return Response.json({ ok: true, cerradas: await cerrarSesionesEmpresa(u) });
    if (d.accion === "cerrar_sesion") await cerrarSesion(u, d.sesionId);
    else if (d.accion === "cerrar_todas") await cerrarSesionesDe(u, d.usuarioId);
    else await desbloquear(u, d.usuarioId);
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
