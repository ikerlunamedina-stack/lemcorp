// /api/v1/kardex?productoId=...&almacenId=...  → movimientos validados (HECHO) de un producto, con entradas,
// salidas y saldo. Sin almacén: kardex de toda la empresa (las transferencias internas no cambian el saldo).
// El saldo se calcula hacia atrás desde el stock físico actual, así la última fila siempre coincide con el stock real.
// El almacenero solo puede ver su almacén.
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { paramObligatorio } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";
import { ErrorNegocio, respuestaError } from "@/lib/server/inventario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITE = 1000;

export async function GET(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN", "SUPERVISOR", "ALMACENERO", "CONSULTA");
    const productoId = paramObligatorio(req, "productoId");
    let almacenId = new URL(req.url).searchParams.get("almacenId") || null;
    if (u.rol === "ALMACENERO") {
      if (almacenId && almacenId !== u.almacenId) throw new ErrorNegocio("Solo puedes ver el kardex de tu almacén", 403);
      almacenId = u.almacenId ?? "-";
    }

    const producto = await db.producto.findFirst({
      where: { id: productoId, empresaId: u.empresaId },
      select: { id: true, sku: true, nombre: true, udm: true, requiereSerie: true },
    });
    if (!producto) throw new ErrorNegocio("Producto no encontrado", 404);
    const almacen = almacenId
      ? await db.almacen.findFirst({ where: { id: almacenId, empresaId: u.empresaId }, select: { id: true, nombre: true, codigo: true } })
      : null;
    if (almacenId && !almacen) throw new ErrorNegocio("Almacén no encontrado", 404);

    const movWhere: Prisma.MovimientoWhereInput = {
      empresaId: u.empresaId,
      estado: "HECHO",
      ...(almacenId ? { OR: [{ almacenOrigenId: almacenId }, { almacenDestinoId: almacenId }] } : {}),
    };
    const [stock, items] = await Promise.all([
      db.stock.aggregate({ where: { productoId, ...(almacenId ? { almacenId } : { almacen: { empresaId: u.empresaId } }) }, _sum: { cantidad: true } }),
      db.movimientoItem.findMany({
        where: { productoId, movimiento: movWhere },
        orderBy: { movimiento: { createdAt: "desc" } },
        take: LIMITE + 1,
        select: {
          id: true, cantidad: true, series: true,
          movimiento: {
            select: {
              id: true, tipo: true, referencia: true, tipoOperacion: true, fecha: true, validadoEn: true, usuario: true, legacyId: true,
              almacenOrigenId: true, almacenDestinoId: true, documento: true,
              almacenOrigen: { select: { nombre: true } },
              almacenDestino: { select: { nombre: true } },
              persona: { select: { nombre: true } },
            },
          },
        },
      }),
    ]);

    const truncado = items.length > LIMITE;
    const filas = items.slice(0, LIMITE).map((it) => {
      const m = it.movimiento;
      const entra = almacenId ? m.almacenDestinoId === almacenId : !!m.almacenDestinoId && !m.almacenOrigenId;
      const sale = almacenId ? m.almacenOrigenId === almacenId : !!m.almacenOrigenId && !m.almacenDestinoId;
      return {
        id: it.id,
        movimientoId: m.id,
        tipo: m.tipo,
        referencia: m.referencia,
        tipoOperacion: m.tipoOperacion,
        fecha: (m.validadoEn ?? m.fecha).toISOString(),
        origen: m.almacenOrigen?.nombre ?? null,
        destino: m.almacenDestino?.nombre ?? null,
        persona: m.persona?.nombre ?? null,
        documento: m.documento,
        usuario: m.usuario,
        anterior: !!m.legacyId,
        entrada: entra ? it.cantidad : 0,
        salida: sale ? it.cantidad : 0,
        series: it.series,
        saldo: 0,
      };
    }).sort((a, b) => b.fecha.localeCompare(a.fecha));

    // Saldo hacia atrás desde el stock actual (filas de la más reciente a la más antigua)
    const stockActual = stock._sum.cantidad ?? 0;
    let saldo = stockActual;
    for (const f of filas) {
      f.saldo = saldo;
      saldo -= f.entrada - f.salida;
    }

    return Response.json({
      ok: true, producto, almacen, stockActual, truncado,
      totales: { entradas: filas.reduce((s, f) => s + f.entrada, 0), salidas: filas.reduce((s, f) => s + f.salida, 0) },
      filas,
    });
  } catch (e) {
    return respuestaError(e);
  }
}
