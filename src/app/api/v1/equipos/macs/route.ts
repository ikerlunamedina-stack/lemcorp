// /api/v1/equipos/macs  POST { filas: [{ serie, mac?, cmMac?, mtaMac?, ua? }], guardar }
//   Completa MAC / CM MAC / MTA MAC / UA de equipos que ya existen (desde el Excel del operador).
//   guardar=false → solo revisa y devuelve qué pasaría con cada fila. ADMIN, SUPERVISOR o ALMACENERO.
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { completarMacs } from "@/lib/server/equipos-macs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const txt = z.string().max(80).optional();

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR", "ALMACENERO");
    const { filas, guardar } = await leerCuerpo(req, z.object({
      filas: z.array(z.object({ serie: z.string().min(1).max(80), mac: txt, cmMac: txt, mtaMac: txt, ua: txt })).min(1).max(5000),
      guardar: z.boolean(),
    }));
    const r = await completarMacs(u.empresaId, filas, guardar);
    if (guardar) await registrar(u, "Completó MAC desde Excel", "Equipo", { detalle: `${filas.length} fila(s)` });
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return respuestaError(e);
  }
}
