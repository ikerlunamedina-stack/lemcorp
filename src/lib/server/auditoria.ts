// Historial de cambios (auditoría): quién hizo qué y cuándo, por empresa (tabla Auditoria).
// `registrar` nunca hace fallar la operación: si no puede guardar el registro, solo lo avisa en el log.
// Lo leen el ADMIN y logística en /historial (`listarAuditoria`).
import type { TipoMovimiento } from "@prisma/client";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

export const ENTIDAD_DOC: Record<TipoMovimiento, string> = { ENTRADA: "Recepción", TRANSFERENCIA: "Transferencia", SALIDA: "Salida", AJUSTE: "Ajuste" };
export const ACCION_DOC: Record<string, string> = { revision: "Envió a revisión", aprobar: "Aprobó", borrador: "Volvió a borrador", validar: "Validó", cancelar: "Canceló" };
export const ACCION_OT: Record<string, string> = { enviar: "Envió", devolver: "Devolvió al técnico", liquidar: "Liquidó", cancelar: "Canceló", reabrir: "Reabrió" };

type Quien = Pick<UsuarioSesion, "id" | "nombre" | "empresaId">;

export async function registrar(u: Quien, accion: string, entidad: string, o: { id?: string | null; ref?: string | null; detalle?: string | null; empresaId?: string } = {}) {
  try {
    await db.auditoria.create({
      data: {
        empresaId: o.empresaId ?? u.empresaId, usuarioId: u.id.startsWith("qa") ? null : u.id, usuario: u.nombre,
        accion, entidad, entidadId: o.id ?? null, referencia: o.ref?.slice(0, 160) ?? null, detalle: o.detalle?.slice(0, 500) ?? null,
      },
    });
  } catch (e) {
    console.error("[auditoria] no se pudo registrar:", accion, entidad, e instanceof Error ? e.message : e);
  }
}

export async function listarAuditoria(u: UsuarioSesion, f: { desde?: Date; hasta?: Date; entidad?: string; usuarioId?: string }) {
  if (u.rol !== "ADMIN" && u.rol !== "SUPERVISOR") throw new ErrorNegocio("Solo el administrador o logística ven el historial", 403);
  const registros = await db.auditoria.findMany({
    where: {
      empresaId: u.empresaId,
      ...(f.desde || f.hasta ? { createdAt: { ...(f.desde ? { gte: f.desde } : {}), ...(f.hasta ? { lt: f.hasta } : {}) } } : {}),
      ...(f.entidad ? { entidad: f.entidad } : {}),
      ...(f.usuarioId ? { usuarioId: f.usuarioId } : {}),
    },
    orderBy: { createdAt: "desc" }, take: 1000,
    select: { id: true, createdAt: true, usuario: true, usuarioId: true, accion: true, entidad: true, entidadId: true, referencia: true, detalle: true },
  });
  return registros;
}
