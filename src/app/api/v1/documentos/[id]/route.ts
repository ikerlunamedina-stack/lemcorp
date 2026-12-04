// /api/v1/documentos/[id]
//  GET                       → detalle (cualquier rol)
//  PUT  { ...documento }     → edita (solo en BORRADOR)
//  PATCH { documento }      → completa la guía de remisión (hasta validar)
//  POST { accion }           → revision | aprobar | borrador | validar | cancelar
//     aprobar: ADMIN o SUPERVISOR (o el almacenero de origen si es un pedido del técnico: "despachar")
//     validar: si el destino es un técnico con usuario, solo él confirma desde su celular (/api/v1/reabastecimiento)
import { ACCION_DOC, ENTIDAD_DOC, registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { accionDocumento, actualizarDocumento, actualizarGuia, obtenerDocumento } from "@/lib/server/documentos";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { esPedidoTecnico } from "@/lib/reabastecimiento-meta";
import { avisoDespacho } from "@/lib/server/personal-equipo";
import { documentoSchema, exigirModuloDocumento, exigirPermisoDocumento, fechaONull } from "../esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const documento = await obtenerDocumento(id, u.empresaId);
    exigirModuloDocumento(u, documento.tipo);
    return Response.json({ ok: true, documento });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const actual = await obtenerDocumento(id, u.empresaId);
    exigirPermisoDocumento(u, actual.tipo, actual);
    const d = await leerCuerpo(req, documentoSchema);
    exigirPermisoDocumento(u, actual.tipo, d);
    const documento = await actualizarDocumento(id, { ...d, tipo: actual.tipo, fechaTraslado: fechaONull(d.fechaTraslado), empresaId: u.empresaId });
    await registrar(u, "Editó", ENTIDAD_DOC[actual.tipo], { id, ref: actual.referencia });
    return Response.json({ ok: true, documento });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const { accion } = await leerCuerpo(req, z.object({ accion: z.enum(["revision", "aprobar", "borrador", "validar", "cancelar"]) }));
    const actual = await obtenerDocumento(id, u.empresaId);
    exigirPermisoDocumento(u, actual.tipo, actual);
    if (accion === "aprobar" && u.rol !== "ADMIN" && u.rol !== "SUPERVISOR" && !(u.rol === "ALMACENERO" && esPedidoTecnico(actual))) {
      throw new ErrorNegocio("Solo un supervisor o administrador puede aprobar", 403);
    }
    if (accion === "validar" && actual.confirmaTecnico) {
      throw new ErrorNegocio(`Este material lo confirma ${actual.confirmaTecnico} desde su celular cuando lo recibe. Así nadie le carga material sin su confirmación.`, 403);
    }
    const resultado = await accionDocumento(id, u.empresaId, accion);
    // Despacho (aprobar o validar material que sale) fuera del horario de despacho de la persona: se deja, pero se avisa y se anota
    const aviso = (accion === "aprobar" || accion === "validar") && (actual.tipo === "TRANSFERENCIA" || actual.tipo === "SALIDA") ? await avisoDespacho(u) : null;
    await registrar(u, ACCION_DOC[accion] ?? accion, ENTIDAD_DOC[actual.tipo], { id, ref: actual.referencia, detalle: aviso ? "Fuera del horario de despacho" : null });
    return Response.json({ ok: true, documento: resultado, ...(aviso ? { aviso } : {}) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const u = await requerirUsuario();
    const { id } = await params;
    const { documento } = await leerCuerpo(req, z.object({ documento: z.string().max(60) }));
    const actual = await obtenerDocumento(id, u.empresaId);
    exigirPermisoDocumento(u, actual.tipo, actual);
    const resultado = await actualizarGuia(id, u.empresaId, documento);
    await registrar(u, "Completó la guía", ENTIDAD_DOC[actual.tipo], { id, ref: actual.referencia, detalle: `Guía ${documento}` });
    return Response.json({ ok: true, documento: resultado });
  } catch (e) {
    return respuestaError(e);
  }
}
