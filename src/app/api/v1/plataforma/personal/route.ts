// /api/v1/plataforma/personal  (solo el dueño de Pirwa) — preparar la sección Personal en la base.
//  GET  → { listo, faltan }             qué tablas de Personal faltan
//  POST → { listo, faltan, creadas }    crea las que falten (solo agrega tablas; ver src/lib/server/preparar-personal.ts)
import { registrar } from "@/lib/server/auditoria";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { exigirPlataforma } from "@/lib/server/plataforma";
import { estadoPersonal, prepararPersonal } from "@/lib/server/preparar-personal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    await exigirPlataforma(u);
    return Response.json({ ok: true, ...(await estadoPersonal()) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST() {
  try {
    const u = await requerirUsuario();
    await exigirPlataforma(u);
    const r = await prepararPersonal();
    if (r.creadas.length) await registrar(u, "Preparó", "Sección Personal", { detalle: `Tablas creadas: ${r.creadas.join(", ")}` });
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return respuestaError(e);
  }
}
