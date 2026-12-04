// /api/v1/documentos/masivo?clase=recepciones|transferencias|salidas
//  POST { accion: "revisar", ids } → qué documentos se pueden llevar a Hecho y por qué no los demás (no cambia nada)
//  POST { accion: "validar", ids } → vuelve a revisar y valida solo los que pasan (los demás no se tocan)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { MAX_MASIVO, revisarMasivo, validarMasivo } from "@/lib/server/validar-masivo";
import { exigirModuloDocumento, tipoDeClase } from "../esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const tipo = tipoDeClase(new URL(req.url).searchParams.get("clase"));
    exigirModuloDocumento(u, tipo);
    if (u.rol === "CONSULTA" || u.rol === "TECNICO") throw new ErrorNegocio("Tu rol no valida documentos", 403);
    if (tipo === "AJUSTE") throw new ErrorNegocio("Pirwa no usa ajustes de inventario", 403);
    const { accion, ids } = await leerCuerpo(req, z.object({ accion: z.enum(["revisar", "validar"]), ids: z.array(z.string().max(40)).min(1).max(MAX_MASIVO) }));
    const unicos = [...new Set(ids)];
    if (accion === "revisar") return Response.json({ ok: true, documentos: await revisarMasivo(u, tipo, unicos) });
    return Response.json({ ok: true, ...(await validarMasivo(u, tipo, unicos)) });
  } catch (e) {
    return respuestaError(e);
  }
}
