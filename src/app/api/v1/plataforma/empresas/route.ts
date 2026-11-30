// /api/v1/plataforma/empresas  (solo el dueño de Pirwa; ver src/lib/server/plataforma.ts)
//  GET                                         → empresas clientes con usuarios, almacenes, técnicos, uso y último acceso
//  POST { empresa, proyecto, zonas[], admin }   → alta completa de una contrata (contraseña temporal del admin, UNA vez)
//  PATCH { id, activo }                         → suspender / reactivar una empresa
//  PATCH { id, accion: "nuevo_acceso" }          → otra contraseña temporal para su administrador (UNA vez)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { cambiarEstadoEmpresa, crearEmpresaCompleta, exigirPlataforma, listarEmpresas, nuevoAccesoAdmin } from "@/lib/server/plataforma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const u = await requerirUsuario();
    await exigirPlataforma(u);
    return Response.json({ ok: true, empresas: await listarEmpresas() });
  } catch (e) {
    return respuestaError(e);
  }
}

const alta = z.object({
  empresa: z.object({ nombre: z.string().min(2).max(120), ruc: z.string().max(20).optional() }),
  proyecto: z.string().max(120),
  zonas: z.array(z.string().max(120)).min(1).max(30),
  admin: z.object({ nombre: z.string().min(2).max(120), usuario: z.string().min(3).max(40), email: z.string().max(160).optional() }),
});

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    await exigirPlataforma(u);
    const r = await crearEmpresaCompleta(await leerCuerpo(req, alta));
    return Response.json({ ok: true, ...r }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const u = await requerirUsuario();
    await exigirPlataforma(u);
    const d = await leerCuerpo(req, z.union([
      z.object({ id: z.string().min(1).max(80), activo: z.boolean() }),
      z.object({ id: z.string().min(1).max(80), accion: z.literal("nuevo_acceso") }),
    ]));
    if ("accion" in d) return Response.json({ ok: true, ...(await nuevoAccesoAdmin(d.id)) });
    return Response.json({ ok: true, empresa: await cambiarEstadoEmpresa(d.id, d.activo) });
  } catch (e) {
    return respuestaError(e);
  }
}
