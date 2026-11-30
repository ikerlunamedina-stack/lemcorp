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

    // ── Gráficos ──
    const desde = new Date(); desde.setMonth(desde.getMonth() - 5, 1); desde.setHours(0, 0, 0, 0);
    const hace90 = new Date(Date.now() - 90 * 86400000);
    const filtroStock = soloAlmacen ? Prisma.sql`AND (a.id = ${soloAlmacen} OR a."padreId" = ${soloAlmacen})` : Prisma.empty;
    const filtroMov = soloAlmacen ? Prisma.sql`AND ("almacenOrigenId" = ${soloAlmacen} OR "almacenDestinoId" = ${soloAlmacen})` : Prisma.empty;
    // Se lanzan a la vez que las consultas de arriba (una sola espera a la base)
    const hace365 = new Date(); hace365.setDate(hace365.getDate() - 365); hace365.setHours(0, 0, 0, 0);
    const graficosP = Promise.all([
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
      // Productos en o bajo su mínimo (stock físico total)
      db.$queryRaw<{ sku: string; nombre: string; total: number; minimo: number }[]>`
        SELECT p.sku, p.nombre, COALESCE(SUM(s.cantidad), 0)::int AS total, p."stockMin" AS minimo
        FROM "Producto" p
        LEFT JOIN "Stock" s ON s."productoId" = p.id
          AND s."almacenId" IN (SELECT a.id FROM "Almacen" a WHERE a."empresaId" = ${u.empresaId} ${filtroStock})
        WHERE p."empresaId" = ${u.empresaId} AND p.activo AND p."stockMin" > 0
        GROUP BY p.id
        HAVING COALESCE(SUM(s.cantidad), 0) <= p."stockMin"
        ORDER BY COALESCE(SUM(s.cantidad), 0)::float / p."stockMin" ASC
        LIMIT 50`,
      // Lo que más sale (salidas validadas, incluye lo instalado en liquidaciones), últimos 90 días
      db.$queryRaw<{ nombre: string; udm: string | null; total: number }[]>`
        SELECT p.nombre, p.udm, SUM(i.cantidad)::int AS total
        FROM "MovimientoItem" i JOIN "Movimiento" m ON m.id = i."movimientoId" JOIN "Producto" p ON p.id = i."productoId"
        WHERE m."empresaId" = ${u.empresaId} AND m."legacyId" IS NULL AND m.tipo = 'SALIDA' AND m.estado = 'HECHO'
          AND COALESCE(m."validadoEn", m.fecha) >= ${hace90} ${soloAlmacen ? Prisma.sql`AND (m."almacenOrigenId" = ${soloAlmacen})` : Prisma.empty}
        GROUP BY p.id, p.nombre, p.udm
        ORDER BY 3 DESC
        LIMIT 6`,
      // Valor por producto (para categorías y clasificación ABC)
      db.$queryRaw<{ categoria: string | null; propiedad: string; unidades: number; valor: number }[]>`
        SELECT p.categoria, p.propiedad::text AS propiedad, SUM(s.cantidad)::int AS unidades, COALESCE(SUM(s.cantidad * COALESCE(p.precio, 0)), 0)::float AS valor
        FROM "Stock" s JOIN "Almacen" a ON a.id = s."almacenId" JOIN "Producto" p ON p.id = s."productoId"
        WHERE a."empresaId" = ${u.empresaId} AND s.cantidad > 0 ${filtroStock}
        GROUP BY p.id, p.categoria, p.propiedad`,
      // Velocidad operativa: lo despachado a cuadrillas (consignación entregada validada) por día, último año
      db.$queryRaw<{ dia: string; unidades: number; valor: number }[]>`
        SELECT to_char((COALESCE(m."validadoEn", m.fecha) AT TIME ZONE 'UTC') AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS dia, SUM(i.cantidad)::int AS unidades,
               COALESCE(SUM(i.cantidad * COALESCE(i."precioUnitario", p.precio, 0)), 0)::float AS valor
        FROM "MovimientoItem" i JOIN "Movimiento" m ON m.id = i."movimientoId" JOIN "Producto" p ON p.id = i."productoId"
        WHERE m."empresaId" = ${u.empresaId} AND m."legacyId" IS NULL AND m.estado = 'HECHO'
          AND m."tipoOperacion" = 'CONSIGNACION_ENTREGADA' AND COALESCE(m."validadoEn", m.fecha) >= ${hace365} ${filtroMov}
        GROUP BY 1`,
      db.producto.count({ where: { empresaId: u.empresaId, activo: true } }),
      db.movimiento.count({ where: { ...docsWhere, estado: "HECHO", tipoOperacion: "CONSIGNACION_ENTREGADA" } }),
      db.equipo.groupBy({
        by: ["estado"],
        where: { empresaId: u.empresaId, ...(soloAlmacen ? { almacen: { OR: [{ id: soloAlmacen }, { padreId: soloAlmacen }] } } : {}) },
        _count: { _all: true },
      }),
    ]);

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

    const [stockAlm, porMes, porUsuario, criticos, despachados, porProducto, velocidad, nProductos, nDespachos, equiposEstado] = await graficosP;

    // Categorías (por valor si hay precios, si no por unidades)
    const cats = new Map<string, { unidades: number; valor: number }>();
    for (const r of porProducto) {
      const k = r.categoria?.trim() || "Sin categoría";
      const c = cats.get(k) ?? { unidades: 0, valor: 0 };
      c.unidades += r.unidades; c.valor += r.valor; cats.set(k, c);
    }
    // ABC: A = productos que suman el 80 % del valor, B = el siguiente 15 %, C = el resto
    const valores = porProducto.map((r) => r.valor).filter((v) => v > 0).sort((a, b) => b - a);
    const totalValor = valores.reduce((s, v) => s + v, 0);
    const abc = { A: 0, B: 0, C: 0 };
    let acumulado = 0;
    for (const v of valores) {
      const antes = acumulado / (totalValor || 1);
      acumulado += v;
      if (antes < 0.8) abc.A++; else if (antes < 0.95) abc.B++; else abc.C++;
    }
    const meses = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(desde); d.setMonth(desde.getMonth() + i);
      const fila = { mes: d.toISOString().slice(0, 7), ENTRADA: 0, TRANSFERENCIA: 0, SALIDA: 0, AJUSTE: 0 };
      for (const r of porMes) if (new Date(r.mes).toISOString().slice(0, 7) === fila.mes) fila[r.tipo as "ENTRADA"] = r.n;
      return fila;
    });
    const hayPrecios = stockAlm.some((a) => a.valor > 0);
    // Propio (de la empresa) y consignado (del operador), por valor y unidades
    const propiedad = { propio: { valor: 0, unidades: 0 }, consignado: { valor: 0, unidades: 0 } };
    for (const r of porProducto) {
      const k = r.propiedad === "PROPIO" ? "propio" : "consignado";
      propiedad[k].valor += r.valor; propiedad[k].unidades += r.unidades;
    }
    const graficos = {
      propiedad,
      valorStock: stockAlm.reduce((s, a) => s + a.valor, 0),
      unidades: stockAlm.reduce((s, a) => s + a.unidades, 0),
      hayPrecios,
      almacenes: [...stockAlm].sort((x, y) => (hayPrecios ? y.valor - x.valor : y.unidades - x.unidades)).slice(0, 7),
      meses,
      usuarios: porUsuario.map((r) => ({ usuario: r.usuario as string, n: r._count._all })),
      criticos: { total: criticos.length, lista: criticos.slice(0, 8) },
      despachados,
      categorias: [...cats.entries()].map(([nombre, c]) => ({ nombre, ...c }))
        .sort((x, y) => (hayPrecios ? y.valor - x.valor : y.unidades - x.unidades)).slice(0, 6),
      abc,
      velocidad: velocidad.map((v) => ({ dia: v.dia, unidades: v.unidades, valor: v.valor }))
        .sort((x, y) => x.dia.localeCompare(y.dia)),
      productos: nProductos,
      despachos: nDespachos,
      equipos: Object.fromEntries(equiposEstado.map((e) => [e.estado, e._count._all])) as Partial<Record<"DISPONIBLE" | "AVERIADO" | "EN_RETIRO" | "DESPACHADO", number>>,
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
