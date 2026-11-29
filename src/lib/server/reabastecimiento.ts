// Reabastecimiento pedido por el técnico (control contra movimientos sin su autorización):
//  1. El técnico, desde su stock, elige lo que necesita → se crea la transferencia "Consignación entregada"
//     de SU zona a SU almacén, ya EN REVISIÓN (el material queda reservado en la zona).
//  2. El almacenero de la zona la ve y la despacha (= aprobar; puede hacerlo él mismo porque es un pedido del técnico).
//  3. Al recibir el material, el TÉCNICO confirma (= validar) y recién ahí se mueve el stock.
//     Toda consignación entregada a un técnico con usuario activo la confirma solo ese técnico:
//     el almacén no puede cargarle material a su stock sin su confirmación.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { MARCA_PEDIDO_TECNICO, esPedidoTecnico } from "@/lib/reabastecimiento-meta";
import { accionDocumento, crearDocumento, obtenerDocumento } from "@/lib/server/documentos";
import { ErrorNegocio, stockPorAlmacen } from "@/lib/server/inventario";
import { reservasPorUbicacion } from "@/lib/server/reservas";

async function almacenDelTecnico(u: UsuarioSesion) {
  if (u.rol !== "TECNICO" || !u.almacenId) throw new ErrorNegocio("Solo un técnico con almacén asignado puede pedir reabastecimiento", 403);
  const a = await db.almacen.findUnique({ where: { id: u.almacenId }, select: { id: true, nombre: true, padreId: true, empresaId: true, padre: { select: { id: true, nombre: true, activo: true, obra: { select: { nombre: true } } } } } });
  if (!a || a.empresaId !== u.empresaId) throw new ErrorNegocio("Tu almacén no existe", 404);
  return a;
}

/** Lo que ve el técnico al pulsar "Pedir reabastecimiento": sus productos, lo que hay en su zona y sus entregas. */
export async function datosReabastecimiento(u: UsuarioSesion) {
  const a = await almacenDelTecnico(u);
  const zona = a.padre && a.padre.activo ? a.padre : null;

  const [mio, deZona, principalZona, reservasZona, entregas] = await Promise.all([
    stockPorAlmacen(a.id),
    zona ? stockPorAlmacen(zona.id) : Promise.resolve([]),
    zona ? db.ubicacion.findFirst({ where: { almacenId: zona.id, principal: true }, select: { id: true } }) : Promise.resolve(null),
    zona ? reservasPorUbicacion(db, zona.id) : Promise.resolve(new Map<string, number>()),
    entregasDelTecnico(a.id),
  ]);

  type P = { productoId: string; sku: string; nombre: string; udm: string | null; requiereSerie: boolean; tengo: number; enZona: number };
  const productos = new Map<string, P>();
  const fila = (f: (typeof mio)[number]) => {
    let p = productos.get(f.productoId);
    if (!p) { p = { productoId: f.productoId, sku: f.sku, nombre: f.nombre, udm: f.udm, requiereSerie: f.requiereSerie, tengo: 0, enZona: 0 }; productos.set(f.productoId, p); }
    return p;
  };
  for (const f of mio) fila(f).tengo += f.cantidad;
  // Se despacha desde la ubicación principal (STOCK) de la zona: el disponible que cuenta es el de ahí
  for (const f of deZona) {
    if (f.ubicacionId !== principalZona?.id) continue;
    const libre = Math.max(0, f.cantidad - (reservasZona.get(`${f.ubicacionId}|${f.productoId}`) ?? 0));
    if (libre > 0 || productos.has(f.productoId)) fila(f).enZona += libre;
  }
  // Orden alfabético (como un catálogo): el técnico busca por nombre; "ya tienes N" se ve en cada fila
  const lista = [...productos.values()].sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
  return {
    almacen: { id: a.id, nombre: a.nombre },
    zona: zona ? { id: zona.id, nombre: zona.nombre, proyecto: zona.obra.nombre } : null,
    productos: lista,
    entregas,
  };
}

/** Pedidos y entregas que llegan al almacén del técnico: pendientes y los últimos cerrados. */
async function entregasDelTecnico(almacenId: string) {
  const sel = {
    id: true, referencia: true, estado: true, numeroPedido: true, instrucciones: true, observacion: true, usuario: true, createdAt: true, validadoEn: true,
    almacenOrigen: { select: { nombre: true } },
    items: { select: { cantidad: true, series: true, producto: { select: { sku: true, nombre: true, udm: true } } } },
  } as const;
  const base = { almacenDestinoId: almacenId, tipo: "TRANSFERENCIA" as const, tipoOperacion: "CONSIGNACION_ENTREGADA" as const, legacyId: null };
  const [pendientes, cerradas] = await Promise.all([
    db.movimiento.findMany({ where: { ...base, estado: { in: ["BORRADOR", "EN_REVISION", "LISTO"] } }, orderBy: { createdAt: "desc" }, take: 30, select: sel }),
    db.movimiento.findMany({ where: { ...base, estado: { in: ["HECHO", "CANCELADO"] } }, orderBy: { createdAt: "desc" }, take: 10, select: sel }),
  ]);
  // Los borradores que no pidió el técnico son trabajo interno del almacén: no se le muestran
  return [...pendientes.filter((d) => d.estado !== "BORRADOR" || esPedidoTecnico(d)), ...cerradas].map((d) => ({ ...d, pedido: esPedidoTecnico(d) }));
}

/** El técnico crea su pedido: transferencia zona → técnico, enviada a revisión (reserva el material). */
export async function crearPedidoTecnico(u: UsuarioSesion, items: { productoId: string; cantidad: number }[], nota?: string) {
  const a = await almacenDelTecnico(u);
  if (!a.padreId || !a.padre?.activo) throw new ErrorNegocio("Tu almacén no tiene un almacén de zona asignado. Pide a logística que lo asigne.");
  const limpios = items.filter((i) => i.cantidad > 0);
  if (!limpios.length) throw new ErrorNegocio("Elige al menos un producto y su cantidad");
  const doc = await crearDocumento({
    empresaId: u.empresaId,
    tipo: "TRANSFERENCIA",
    tipoOperacion: "CONSIGNACION_ENTREGADA",
    almacenOrigenId: a.padreId,
    almacenDestinoId: a.id,
    numeroPedido: MARCA_PEDIDO_TECNICO,
    instrucciones: nota?.trim() ? `Nota del técnico: ${nota.trim()}` : undefined,
    usuario: u.nombre,
    items: limpios,
  });
  try {
    return await accionDocumento(doc.id, u.empresaId, "revision");
  } catch (e) {
    // No alcanzó el stock de la zona: se quita el borrador recién creado (no queda nada a medias)
    await db.movimiento.deleteMany({ where: { id: doc.id, estado: "BORRADOR" } });
    throw e;
  }
}

/** Acciones del técnico sobre lo que le llega: confirmar que lo recibió, cancelar su pedido o reportar un problema. */
export async function accionTecnico(u: UsuarioSesion, id: string, accion: "confirmar" | "cancelar" | "reportar", nota?: string) {
  const a = await almacenDelTecnico(u);
  const d = await obtenerDocumento(id, u.empresaId, "TRANSFERENCIA");
  if (d.almacenDestinoId !== a.id || d.tipoOperacion !== "CONSIGNACION_ENTREGADA") throw new ErrorNegocio("Este documento no es para tu almacén", 403);

  if (accion === "confirmar") {
    if (d.estado !== "LISTO") throw new ErrorNegocio(d.estado === "HECHO" ? "Ya lo confirmaste" : "El almacén todavía no lo despacha", 409);
    return accionDocumento(id, u.empresaId, "validar", "TRANSFERENCIA", { confirmadoPorTecnico: true });
  }
  if (accion === "cancelar") {
    if (!esPedidoTecnico(d)) throw new ErrorNegocio("Solo puedes cancelar tus propios pedidos", 403);
    if (d.estado !== "EN_REVISION" && d.estado !== "BORRADOR") throw new ErrorNegocio("El almacén ya lo despachó: si no lo quieres, usa «Reportar problema»", 409);
    return accionDocumento(id, u.empresaId, "cancelar");
  }
  // reportar: vuelve a borrador para que el almacén lo corrija, con la nota del técnico
  if (d.estado !== "LISTO") throw new ErrorNegocio("Solo se reporta un problema de algo ya despachado", 409);
  const texto = nota?.trim();
  if (!texto) throw new ErrorNegocio("Escribe qué pasó (falta material, no es lo que pediste…)");
  await accionDocumento(id, u.empresaId, "borrador");
  const obs = [d.observacion, `Reporte de ${u.nombre} (${new Date().toLocaleDateString("es-PE", { timeZone: "America/Lima" })}): ${texto}`].filter(Boolean).join("\n");
  await db.movimiento.update({ where: { id }, data: { observacion: obs.slice(0, 1000) } });
  return obtenerDocumento(id, u.empresaId);
}
