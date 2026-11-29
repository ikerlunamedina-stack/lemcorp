// /api/v1/panel → resumen para la página de inicio (solo datos del sistema nuevo):
// documentos pendientes por clase y estado, SOT por estado, almacenes, últimos documentos y los datos de los
// gráficos (valor del stock por almacén, documentos validados por mes y operaciones por usuario).
// El almacenero solo ve lo que toca a su almacén.
import { Prisma } from "@prisma/client";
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

    // ── Gráficos ──
    const desde = new Date(); desde.setMonth(desde.getMonth() - 5, 1); desde.setHours(0, 0, 0, 0);
    const hace90 = new Date(Date.now() - 90 * 86400000);
    const filtroStock = soloAlmacen ? Prisma.sql`AND (a.id = ${soloAlmacen} OR a."padreId" = ${soloAlmacen})` : Prisma.empty;
    const filtroMov = soloAlmacen ? Prisma.sql`AND ("almacenOrigenId" = ${soloAlmacen} OR "almacenDestinoId" = ${soloAlmacen})` : Prisma.empty;
    const [stockAlm, porMes, porUsuario] = await Promise.all([
      db.$queryRaw<{ almacenId: string; nombre: string; unidades: number; valor: number }[]>`
        SELECT a.id AS "almacenId", a.nombre, SUM(s.cantidad)::int AS unidades,
               COALESCE(SUM(s.cantidad * COALESCE(p.precio, 0)), 0)::float AS valor
        FROM "Stock" s JOIN "Almacen" a ON a.id = s."almacenId" JOIN "Producto" p ON p.id = s."productoId"
        WHERE a."empresaId" = ${u.empresaId} AND s.cantidad > 0 ${filtroStock}
        GROUP BY a.id, a.nombre`,
      db.$queryRaw<{ mes: Date; tipo: string; n: number }[]>`
        SELECT date_trunc('month', COALESCE("validadoEn", fecha)) AS mes, tipo::text AS tipo, COUNT(*)::int AS n
        FROM "Movimiento"
        WHERE "empresaId" = ${u.empresaId} AND "legacyId" IS NULL AND referencia IS NOT NULL
          AND estado = 'HECHO' AND COALESCE("validadoEn", fecha) >= ${desde} ${filtroMov}
        GROUP BY 1, 2`,
      db.movimiento.groupBy({
        by: ["usuario"],
        where: { ...docsWhere, usuario: { not: null }, createdAt: { gte: hace90 } },
        _count: { _all: true },
        orderBy: { _count: { usuario: "desc" } },
        take: 6,
      }),
    ]);
    const meses = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(desde); d.setMonth(desde.getMonth() + i);
      const fila = { mes: d.toISOString().slice(0, 7), ENTRADA: 0, TRANSFERENCIA: 0, SALIDA: 0, AJUSTE: 0 };
      for (const r of porMes) if (new Date(r.mes).toISOString().slice(0, 7) === fila.mes) fila[r.tipo as "ENTRADA"] = r.n;
      return fila;
    });
    const hayPrecios = stockAlm.some((a) => a.valor > 0);
    const graficos = {
      valorStock: stockAlm.reduce((s, a) => s + a.valor, 0),
      unidades: stockAlm.reduce((s, a) => s + a.unidades, 0),
      hayPrecios,
      almacenes: [...stockAlm].sort((x, y) => (hayPrecios ? y.valor - x.valor : y.unidades - x.unidades)).slice(0, 7),
      meses,
      usuarios: porUsuario.map((r) => ({ usuario: r.usuario as string, n: r._count._all })),
    };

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
      graficos,
    });
  } catch (e) {
    return respuestaError(e);
  }
}
