// /api/v1/panel → resumen para la página de inicio (solo datos del sistema nuevo):
// documentos pendientes por clase y estado, SOT por estado, almacenes y últimos documentos.
// El almacenero solo ve lo que toca a su almacén.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requerirUsuario } from "@/lib/server/auth";
import { respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PENDIENTES = ["BORRADOR", "EN_REVISION", "LISTO"] as const;

export async function GET() {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR", "ALMACENERO", "CONSULTA");
    const soloAlmacen = u.rol === "ALMACENERO" ? u.almacenId ?? "-" : null;

    const docsWhere: Prisma.MovimientoWhereInput = {
      empresaId: u.empresaId,
      legacyId: null,
      referencia: { not: null },
      ...(soloAlmacen ? { OR: [{ almacenOrigenId: soloAlmacen }, { almacenDestinoId: soloAlmacen }] } : {}),
    };
    const otWhere: Prisma.OrdenTrabajoWhereInput = {
      empresaId: u.empresaId,
      ...(soloAlmacen ? { almacen: { OR: [{ id: soloAlmacen }, { padreId: soloAlmacen }] } } : {}),
    };

    const [docs, ots, almacenes, recientes] = await Promise.all([
      db.movimiento.groupBy({
        by: ["tipo", "estado"],
        where: { ...docsWhere, estado: { in: [...PENDIENTES] } },
        _count: { _all: true },
      }),
      db.ordenTrabajo.groupBy({ by: ["estado"], where: otWhere, _count: { _all: true } }),
      db.almacen.findMany({
        where: { empresaId: u.empresaId, activo: true, obra: { activo: true } },
        select: { tipo: true, padreId: true, persona: { select: { id: true } } },
      }),
      db.movimiento.findMany({
        where: docsWhere,
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true, tipo: true, estado: true, referencia: true, tipoOperacion: true, createdAt: true,
          almacenOrigen: { select: { nombre: true } },
          almacenDestino: { select: { nombre: true } },
        },
      }),
    ]);

    const esContrata = (a: (typeof almacenes)[number]) => a.tipo === "CONTRATISTA" || !!a.padreId || !!a.persona;
    return Response.json({
      ok: true,
      documentos: docs.map((d) => ({ tipo: d.tipo, estado: d.estado, cantidad: d._count._all })),
      ordenes: Object.fromEntries(ots.map((o) => [o.estado, o._count._all])),
      almacenes: {
        principales: almacenes.filter((a) => !esContrata(a)).length,
        contratas: almacenes.filter(esContrata).length,
      },
      recientes,
    });
  } catch (e) {
    return respuestaError(e);
  }
}
