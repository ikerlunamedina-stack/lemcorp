// /api/v1/asistencia — MI asistencia (cualquier usuario, también el técnico; cada uno solo ve y marca la suya).
//  GET                                         → mi horario (hoy y la semana), mis marcas de hoy y de los últimos 14 días, qué me toca marcar
//  POST { tipo: ENTRADA|SALIDA, lat?, lng?, precision? } → { marca }   (la ubicación la da el celular o la PC al marcar)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { asegurarPersonal } from "@/lib/server/preparar-personal";
import { marcar, miAsistencia } from "@/lib/server/personal-equipo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    return Response.json({ ok: true, ...(await miAsistencia(u)) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    await asegurarPersonal();
    const d = await leerCuerpo(req, z.object({
      tipo: z.enum(["ENTRADA", "SALIDA"]),
      lat: z.number().nullable().optional(),
      lng: z.number().nullable().optional(),
      precision: z.number().nullable().optional(),
    }));
    return Response.json({ ok: true, marca: await marcar(u, d.tipo, d) }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
