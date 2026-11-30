// Stock valorizado a una fecha: cuánto había en cada almacén (zonas y técnicos) al cierre de ese día,
// por producto, con su valor (cantidad × precio actual) separado en propio y consignado.
// Se calcula hacia atrás desde el stock actual, deshaciendo los documentos validados después de esa fecha.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

const r2 = (x: number) => Math.round(x * 100) / 100;

export async function stockValorizado(u: UsuarioSesion, cierre: Date) {
  if (u.rol === "TECNICO") throw new ErrorNegocio("El técnico ve su stock en Mi stock", 403);
  const filtroAlm = u.rol === "ALMACENERO" ? { OR: [{ id: u.almacenId ?? "—" }, { padreId: u.almacenId ?? "—" }] } : {};
  const almacenes = await db.almacen.findMany({
    where: { empresaId: u.empresaId, ...filtroAlm },
    select: { id: true, nombre: true, codigo: true, activo: true, padreId: true, padre: { select: { nombre: true } }, persona: { select: { nombre: true } } },
  });
  const ids = almacenes.map((a) => a.id);
  const [stock, despues] = await Promise.all([
    db.stock.groupBy({ by: ["almacenId", "productoId"], where: { almacenId: { in: ids } }, _sum: { cantidad: true } }),
    // Lo que se movió DESPUÉS del cierre (se deshace para volver a ese día)
    db.movimientoItem.findMany({
      where: { movimiento: { empresaId: u.empresaId, estado: "HECHO", fecha: { gt: cierre }, OR: [{ almacenOrigenId: { in: ids } }, { almacenDestinoId: { in: ids } }] } },
      select: { productoId: true, cantidad: true, movimiento: { select: { almacenOrigenId: true, almacenDestinoId: true } } },
    }),
  ]);
  const set = new Set(ids);
  const cant = new Map<string, number>();
  const k = (a: string, p: string) => `${a}|${p}`;
  for (const s of stock) cant.set(k(s.almacenId, s.productoId), s._sum.cantidad ?? 0);
  for (const it of despues) {
    const { almacenOrigenId: o, almacenDestinoId: d } = it.movimiento;
    if (o && d && o === d) continue; // cambio de ubicación dentro del mismo almacén
    if (d && set.has(d)) cant.set(k(d, it.productoId), (cant.get(k(d, it.productoId)) ?? 0) - it.cantidad);
    if (o && set.has(o)) cant.set(k(o, it.productoId), (cant.get(k(o, it.productoId)) ?? 0) + it.cantidad);
  }
  const prodIds = [...new Set([...cant.keys()].map((x) => x.split("|")[1]))];
  const productos = new Map((await db.producto.findMany({
    where: { id: { in: prodIds } }, select: { id: true, sku: true, nombre: true, udm: true, precio: true, propiedad: true },
  })).map((p) => [p.id, p]));

  type FilaProd = { sku: string; nombre: string; udm: string | null; propiedad: string; cantidad: number; precio: number; valor: number };
  const porAlm = new Map<string, FilaProd[]>();
  for (const [clave, cantidad] of cant) {
    if (cantidad === 0) continue;
    const [almId, prodId] = clave.split("|");
    const p = productos.get(prodId);
    if (!p) continue;
    const precio = p.precio ?? 0;
    if (!porAlm.has(almId)) porAlm.set(almId, []);
    porAlm.get(almId)!.push({ sku: p.sku, nombre: p.nombre, udm: p.udm, propiedad: p.propiedad, cantidad, precio, valor: r2(cantidad * precio) });
  }

  const filas = almacenes
    .map((a) => {
      const prods = (porAlm.get(a.id) ?? []).sort((x, y) => y.valor - x.valor || x.nombre.localeCompare(y.nombre, "es"));
      const suma = (f: (p: FilaProd) => boolean) => r2(prods.filter(f).reduce((s, p) => s + p.valor, 0));
      const esTecnico = !!a.padreId || !!a.persona;
      return {
        id: a.id, nombre: a.persona?.nombre ?? a.nombre, codigo: a.codigo, esTecnico, zona: a.padre?.nombre ?? null, activo: a.activo,
        unidades: prods.reduce((s, p) => s + p.cantidad, 0),
        valorPropio: suma((p) => p.propiedad === "PROPIO"), valorConsignado: suma((p) => p.propiedad !== "PROPIO"), valor: suma(() => true),
        productos: prods,
      };
    })
    .filter((a) => a.productos.length > 0)
    .sort((x, y) => Number(x.esTecnico) - Number(y.esTecnico) || y.valor - x.valor);

  return {
    almacenes: filas,
    totales: {
      valor: r2(filas.reduce((s, a) => s + a.valor, 0)),
      propio: r2(filas.reduce((s, a) => s + a.valorPropio, 0)),
      consignado: r2(filas.reduce((s, a) => s + a.valorConsignado, 0)),
      unidades: filas.reduce((s, a) => s + a.unidades, 0),
      enTecnicos: r2(filas.filter((a) => a.esTecnico).reduce((s, a) => s + a.valor, 0)),
    },
    negativos: filas.flatMap((a) => a.productos.filter((p) => p.cantidad < 0).map((p) => `${a.nombre}: ${p.nombre}`)),
  };
}
