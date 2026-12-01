// /api/v1/plataforma/empresas  (solo el dueño de Pirwa; ver src/lib/server/plataforma.ts)
//  GET                                         → empresas clientes con usuarios, almacenes, técnicos, uso y último acceso
//  POST { empresa, proyecto, zonas[], admin }   → alta completa de una contrata (contraseña temporal del admin, UNA vez)
//  PATCH { id, activo }                         → suspender / reactivar una empresa
//  PATCH { id, accion: "nuevo_acceso" }          → otra contraseña temporal para su administrador (UNA vez)
import { registrar } from "@/lib/server/auditoria";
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
    await registrar(u, "Dio de alta", "Empresa cliente", { id: r.empresa.id, ref: r.empresa.nombre, detalle: `Administrador: ${r.admin.usuario}` });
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
    if ("accion" in d) {
      const r = await nuevoAccesoAdmin(d.id);
      await registrar(u, "Generó nuevo acceso del administrador", "Empresa cliente", { id: d.id, ref: r.empresa.nombre });
      return Response.json({ ok: true, ...r });
    }
    const empresa = await cambiarEstadoEmpresa(d.id, d.activo);
    await registrar(u, d.activo ? "Reactivó" : "Suspendió", "Empresa cliente", { id: d.id, ref: empresa.nombre });
    return Response.json({ ok: true, empresa });
  } catch (e) {
    return respuestaError(e);
  }
}
