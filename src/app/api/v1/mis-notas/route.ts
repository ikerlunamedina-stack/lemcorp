// /api/v1/mis-notas — bloc de notas personal (cada usuario solo ve y cambia las suyas; también el técnico)
//  GET                          → { notas } (fijadas primero)
//  POST   { texto }             → { nota }
//  PATCH  { id, texto?, fijada? } → { nota }
//  DELETE ?id=…                 → borra la nota
import { z } from "zod";
import { leerCuerpo, paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { borrarNota, cambiarNota, crearNota, listarNotas } from "@/lib/server/personal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, notas: await listarNotas(u) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const { texto } = await leerCuerpo(req, z.object({ texto: z.string().max(4000) }));
    return Response.json({ ok: true, nota: await crearNota(u, texto) }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario();
    const { id, ...d } = await leerCuerpo(req, z.object({ id: z.string().min(1).max(80), texto: z.string().max(4000).optional(), fijada: z.boolean().optional() }));
    return Response.json({ ok: true, nota: await cambiarNota(u, id, d) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const u = await requerirUsuario();
    await borrarNota(u, paramObligatorio(req, "id"));
    return Response.json({ ok: true });
  } catch (e) {
    return respuestaError(e);
  }
}
