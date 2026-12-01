// Verificación de integridad de los datos de la empresa (la "I" de la tríada CIA). Solo lee.
// Busca lo que nunca debería pasar: stock negativo, registros de una empresa que apuntan a almacenes o productos de
// otra (fuga entre empresas), equipos con serie sin lugar, sesiones abiertas de usuarios desactivados.
// Las consultas usan plantillas con parámetros (sin armar SQL con texto), así que no hay inyección posible.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

export interface ChequeoIntegridad { id: string; titulo: string; n: number; grave: boolean; ayuda: string }

const cuenta = (r: { n: bigint | number }[]) => Number(r[0]?.n ?? 0);

export async function verificarIntegridad(u: UsuarioSesion): Promise<{ chequeos: ChequeoIntegridad[]; revisadoEn: Date }> {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador revisa la integridad", 403);
  const e = u.empresaId;
  const [negativo, stockCruzado, equipoCruzado, personaCruzada, usuarioCruzado, movCruzado, equiposSinLugar, sesionesInactivos] = await Promise.all([
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Stock" s JOIN "Almacen" a ON a.id = s."almacenId" WHERE a."empresaId" = ${e} AND s.cantidad < 0`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Stock" s JOIN "Almacen" a ON a.id = s."almacenId" JOIN "Producto" p ON p.id = s."productoId" WHERE (a."empresaId" = ${e} OR p."empresaId" = ${e}) AND a."empresaId" <> p."empresaId"`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Equipo" q JOIN "Almacen" a ON a.id = q."almacenId" WHERE q."empresaId" = ${e} AND a."empresaId" <> ${e}`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Persona" x JOIN "Almacen" a ON a.id = x."almacenId" WHERE x."empresaId" = ${e} AND a."empresaId" <> ${e}`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Usuario" x JOIN "Almacen" a ON a.id = x."almacenId" WHERE x."empresaId" = ${e} AND a."empresaId" <> ${e}`,
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "Movimiento" m LEFT JOIN "Almacen" o ON o.id = m."almacenOrigenId" LEFT JOIN "Almacen" d ON d.id = m."almacenDestinoId" WHERE m."empresaId" = ${e} AND ((o.id IS NOT NULL AND o."empresaId" <> ${e}) OR (d.id IS NOT NULL AND d."empresaId" <> ${e}))`,
    db.equipo.count({ where: { empresaId: e, estado: { in: ["DISPONIBLE", "EN_RETIRO", "AVERIADO"] }, almacenId: null } }),
    db.sesion.count({ where: { usuario: { empresaId: e, activo: false }, expiresAt: { gt: new Date() } } }),
  ]);
  return {
    revisadoEn: new Date(),
    chequeos: [
      { id: "negativo", titulo: "Stock negativo", n: cuenta(negativo), grave: true, ayuda: "El stock nunca debería quedar bajo cero: revisa el kardex de esos productos." },
      { id: "stock-cruzado", titulo: "Stock con producto de otra empresa", n: cuenta(stockCruzado), grave: true, ayuda: "Datos mezclados entre empresas: avisa a soporte de Pirwa." },
      { id: "equipo-cruzado", titulo: "Equipos en almacenes de otra empresa", n: cuenta(equipoCruzado), grave: true, ayuda: "Datos mezclados entre empresas: avisa a soporte de Pirwa." },
      { id: "persona-cruzada", titulo: "Técnicos con almacén de otra empresa", n: cuenta(personaCruzada), grave: true, ayuda: "Datos mezclados entre empresas: avisa a soporte de Pirwa." },
      { id: "usuario-cruzado", titulo: "Usuarios con almacén de otra empresa", n: cuenta(usuarioCruzado), grave: true, ayuda: "Datos mezclados entre empresas: avisa a soporte de Pirwa." },
      { id: "mov-cruzado", titulo: "Documentos con almacenes de otra empresa", n: cuenta(movCruzado), grave: true, ayuda: "Datos mezclados entre empresas: avisa a soporte de Pirwa." },
      { id: "equipos-sin-lugar", titulo: "Equipos en stock sin almacén", n: equiposSinLugar, grave: false, ayuda: "Equipos que figuran disponibles, retirados o averiados pero sin almacén: ubícalos con una recepción o transferencia." },
      { id: "sesiones-inactivos", titulo: "Sesiones abiertas de usuarios desactivados", n: sesionesInactivos, grave: false, ayuda: "No pueden usarlas (se rechazan), pero conviene cerrarlas desde Sesiones abiertas." },
    ],
  };
}
