// POST /api/v1/ordenes/carga { filas: [{ sot, tecnico, cliente?, documento?, direccion? }] }
//   Carga masiva de SOT (logística): una liquidación PENDIENTE por fila, asignada a su técnico.
//   Responde { creadas, errores: [{ fila, sot, error }] }.  (ADMIN o SUPERVISOR)
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { crearOTsMasivo } from "@/lib/server/ordenes";
import { cargaSchema } from "../esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR");
    const { filas } = await leerCuerpo(req, cargaSchema);
    return Response.json({ ok: true, ...(await crearOTsMasivo(u.empresaId, filas, u.nombre)) });
  } catch (e) {
    return respuestaError(e);
  }
}
