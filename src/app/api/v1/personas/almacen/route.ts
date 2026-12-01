// POST /api/v1/personas/almacen — crea el almacén móvil (CONTRATISTA) de técnicos.  (ADMIN)
//   { obraId, personaId, codigo? }  → uno
//   { obraId, todos: true }         → todos los técnicos activos que aún no tienen almacén
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { crearAlmacenesTecnicos, crearAlmacenTecnico, respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";

const schema = z.union([
  z.object({ obraId: z.string().min(1), personaId: z.string().min(1), codigo: z.string().max(12).optional(), padreId: z.string().optional().nullable() }),
  z.object({ obraId: z.string().min(1), todos: z.literal(true), padreId: z.string().optional().nullable() }),
]);

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    const d = await leerCuerpo(req, schema);
    if ("todos" in d) {
      return Response.json({ ok: true, ...(await crearAlmacenesTecnicos({ empresaId: u.empresaId, obraId: d.obraId, padreId: d.padreId })) }, { status: 201 });
    }
    const almacen = await crearAlmacenTecnico({ empresaId: u.empresaId, personaId: d.personaId, obraId: d.obraId, codigo: d.codigo, padreId: d.padreId });
    await registrar(u, "Creó", "Almacén de técnico", { id: almacen.id, ref: almacen.nombre });
    return Response.json({ ok: true, almacen }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
