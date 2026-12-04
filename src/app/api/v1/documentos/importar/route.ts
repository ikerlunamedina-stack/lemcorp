// /api/v1/documentos/importar — importación masiva de transferencias desde el Excel de operaciones.
//  POST { accion: "revisar", operaciones } → revisa contra el stock real (no escribe)
//  POST { accion: "faltantes", operaciones } → SOLO ADMIN: crea almacenes, técnicos (con su almacén) y productos que no existen
//  POST { accion: "crear",   operaciones } → vuelve a revisar y crea en BORRADOR las válidas (solo sus líneas OK)
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";
import { crearDesdeImportacion, crearFaltantes, revisarImportacion } from "@/lib/server/importar-transferencias";
import { exigirModuloDocumento } from "../esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const txt = (max: number) => z.string().max(max).optional().default("");
const esquema = z.object({
  accion: z.enum(["revisar", "crear", "faltantes"]),
  operaciones: z.array(z.object({
    nOperacion: txt(80), flujo: txt(10), tipoOperacion: txt(80), proyectoMacro: txt(200),
    almacenOrigen: txt(200), ubicacionOrigen: txt(200), almacenDestino: txt(200), ubicacionDestino: txt(200),
    razonSocialDestino: txt(200), rucDniDestino: txt(40), tecnico: txt(200),
    guiaRemision: txt(80), fechaTraslado: z.number().nullable().optional().default(null), observaciones: txt(2000),
    items: z.array(z.object({
      sku: txt(80), producto: txt(300), cantidad: z.number(), series: z.array(z.string().max(80)).max(5000).default([]), requiereSerie: z.boolean().default(false), unidad: txt(40), precioUnitario: z.number().optional(),
    })).max(2000),
  })).min(1).max(1000),
});

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    exigirModuloDocumento(u, "TRANSFERENCIA");
    if (u.rol === "CONSULTA" || u.rol === "TECNICO") throw new ErrorNegocio("Tu rol no registra transferencias", 403);
    const { accion, operaciones } = await leerCuerpo(req, esquema);
    if (accion === "revisar") return Response.json({ ok: true, ...(await revisarImportacion(u, operaciones)) });
    if (accion === "faltantes") return Response.json({ ok: true, ...(await crearFaltantes(u, operaciones)) });
    return Response.json({ ok: true, ...(await crearDesdeImportacion(u, operaciones)) });
  } catch (e) {
    return respuestaError(e);
  }
}
