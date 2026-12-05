// /api/v1/documentos/importar-recepcion — importar UNA recepción (guía SUNAT en PDF o Excel de stock) al sistema nuevo.
//  POST { accion: "revisar", archivo, opciones? } → revisa contra el catálogo y el stock real (no escribe)
//  POST { accion: "crear",   archivo, opciones }  → vuelve a revisar y crea la recepción en BORRADOR con las líneas OK
import { z } from "zod";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";
import { crearRecepcionImportada, OPERACIONES_RECEPCION, revisarRecepcion } from "@/lib/server/importar-recepciones";
import { exigirModuloDocumento } from "../esquema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const txt = (max: number) => z.string().max(max).optional().default("");
const esquema = z.object({
  accion: z.enum(["revisar", "crear"]),
  archivo: z.object({
    origen: z.enum(["pdf", "excel"]),
    guia: txt(80), fechaTraslado: txt(40), rucRemitente: txt(40), nombreRemitente: txt(300), almacenTexto: txt(200),
    lineas: z.array(z.object({
      sku: txt(80), producto: txt(300), cantidad: z.number(), series: z.array(z.string().max(80)).max(5000).default([]), unidad: txt(40),
    })).min(1).max(20000),
  }),
  opciones: z.object({
    almacenId: z.string().max(60).nullable().optional(),
    tipoOperacion: z.enum(OPERACIONES_RECEPCION).nullable().optional(),
    socioId: z.string().max(60).nullable().optional(),
  }).optional().default({}),
});

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario();
    exigirModuloDocumento(u, "ENTRADA");
    const { accion, archivo, opciones } = await leerCuerpo(req, esquema);
    if (accion === "revisar") return Response.json({ ok: true, ...(await revisarRecepcion(u, archivo, opciones)) });
    return Response.json({ ok: true, ...(await crearRecepcionImportada(u, archivo, opciones)) });
  } catch (e) {
    return respuestaError(e);
  }
}
