// /api/v1/movimientos — entradas, salidas, transferencias y ajustes
//  GET  ?almacenId=...&limite=50                                   (cualquier rol)
//  POST { tipo, almacenOrigenId?, almacenDestinoId?, personaId?, documento?, observacion?,
//         items: [{ productoId, cantidad, series? }] }
//       ADMIN / SUPERVISOR: cualquier almacén de su empresa.
//       ALMACENERO: solo desde (o, en entradas, hacia) SU almacén asignado. No puede hacer ajustes.
//       CONSULTA: nunca.
// El usuario que registra se guarda automáticamente desde la sesión.
import { z } from "zod";
import { ErrorNegocio, exigirAlmacenDeEmpresa, listarMovimientos, registrarMovimiento, respuestaError } from "@/lib/server/inventario";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  tipo: z.enum(["ENTRADA", "SALIDA", "TRANSFERENCIA", "AJUSTE"]),
  almacenOrigenId: z.string().optional(),
  almacenDestinoId: z.string().optional(),
  personaId: z.string().optional(),
  documento: z.string().max(60).optional(),
  observacion: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        productoId: z.string().min(1),
        cantidad: z.number().int().positive(),
        series: z.array(z.string().max(80)).max(5000).optional(),
      }),
    )
    .min(1)
    .max(500),
});

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario();
    const url = new URL(req.url);
    const almacenId = url.searchParams.get("almacenId") || undefined;
    if (almacenId) await exigirAlmacenDeEmpresa(almacenId, u.empresaId);
    const movimientos = await listarMovimientos({
      empresaId: u.empresaId,
      almacenId,
      limite: Number(url.searchParams.get("limite")) || undefined,
    });
    return Response.json({ ok: true, movimientos });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR", "ALMACENERO");
    const d = await leerCuerpo(req, schema);
    if (d.tipo === "SALIDA" && !d.personaId) throw new ErrorNegocio("Una salida rápida necesita el técnico que recibe");
    if (u.rol === "ALMACENERO") {
      if (d.tipo === "AJUSTE") throw new ErrorNegocio("Los ajustes de inventario solo los hace un supervisor o administrador", 403);
      const propio = d.tipo === "ENTRADA" ? d.almacenDestinoId : d.almacenOrigenId;
      if (!u.almacenId || propio !== u.almacenId) {
        throw new ErrorNegocio(`Solo puedes registrar movimientos desde tu almacén (${u.almacenNombre ?? "sin asignar"})`, 403);
      }
    }
    const movimiento = await registrarMovimiento({ ...d, empresaId: u.empresaId, usuario: u.nombre });
    return Response.json({ ok: true, movimiento }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}
