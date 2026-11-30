// /api/v1/personas/lote  (solo ADMIN)
//  POST { accion: "completar", filas: [{ tecnico, dni?, zona? }], guardar, crearNuevos? } → DNI y zona (y alta de los que no existen)
//  POST { accion: "usuarios", guardar }                                    → usuarios para técnicos sin usuario (usuario = DNI)
//  guardar=false solo revisa. Las contraseñas temporales se devuelven UNA sola vez.
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { completarTecnicos, crearUsuariosTecnicos } from "@/lib/server/tecnicos-lote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.discriminatedUnion("accion", [
  z.object({
    accion: z.literal("completar"),
    filas: z.array(z.object({ tecnico: z.string().min(1).max(160), dni: z.string().max(20).optional(), zona: z.string().max(120).optional() })).min(1).max(2000),
    guardar: z.boolean(),
    crearNuevos: z.boolean().optional(),
  }),
  z.object({ accion: z.literal("usuarios"), guardar: z.boolean() }),
]);

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    const d = await leerCuerpo(req, schema);
    const r = d.accion === "completar" ? await completarTecnicos(u, d.filas, d.guardar, d.crearNuevos) : await crearUsuariosTecnicos(u, d.guardar);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return respuestaError(e);
  }
}
