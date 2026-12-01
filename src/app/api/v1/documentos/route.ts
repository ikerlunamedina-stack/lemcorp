// /api/v1/documentos?clase=recepciones|transferencias|salidas|ajustes
//  GET  &estado=...        → documentos de esa clase (cualquier rol)
//  POST { ...documento }   → crea en BORRADOR
import { ENTIDAD_DOC, registrar } from "@/lib/server/auditoria";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { crearDocumento, listarDocumentos } from "@/lib/server/documentos";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { documentoSchema, exigirModuloDocumento, exigirPermisoDocumento, fechaONull, tipoDeClase } from "./esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ESTADOS = ["BORRADOR", "EN_REVISION", "LISTO", "HECHO", "CANCELADO"] as const;

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const url = new URL(req.url);
    const tipo = tipoDeClase(url.searchParams.get("clase"));
    exigirModuloDocumento(u, tipo);
    const estado = url.searchParams.get("estado");
    if (estado && !ESTADOS.includes(estado as (typeof ESTADOS)[number])) throw new ErrorNegocio("Estado no válido");
    const documentos = await listarDocumentos(u.empresaId, { tipo, estado: (estado as (typeof ESTADOS)[number]) || undefined });
    return Response.json({ ok: true, documentos });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    const tipo = tipoDeClase(new URL(req.url).searchParams.get("clase"));
    const d = await leerCuerpo(req, documentoSchema);
    exigirPermisoDocumento(u, tipo, d);
    const documento = await crearDocumento({ ...d, tipo, fechaTraslado: fechaONull(d.fechaTraslado), empresaId: u.empresaId, usuario: u.nombre });
    await registrar(u, "Creó", ENTIDAD_DOC[tipo], { id: documento.id, ref: documento.referencia });
    return Response.json({ ok: true, documento }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
