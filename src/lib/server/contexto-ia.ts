// Contexto de Alana: un resumen en texto de los datos REALES de la empresa (no del navegador),
// para que el modelo responda con números exactos sobre almacenes, cuadrillas, reservas,
// documentos pendientes y liquidaciones. También se usa para las respuestas sin modelo.
import { db } from "@/lib/db";

const DIA = 86_400_000;
const n = (x: number) => x.toLocaleString("es-PE");
const dias = (d: Date | null | undefined) => (d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / DIA)) : 0);

export interface ResumenIA {
  texto: string;
  /** Datos sueltos para respuestas rápidas sin modelo */
  datos: {
    unidades: number; reservado: number; productos: number;
    bajoMinimo: { nombre: string; disponible: number; minimo: number }[];
    docsPendientes: number; otsPorLlenar: number; otsEnAprobacion: number;
    tecnicos: { nombre: string; unidades: number; series: number }[];
    retiros: { tecnico: string; unidades: number }[];
  };
}

export async function construirContextoIA(empresaId: string): Promise<ResumenIA> {
  const hace30 = new Date(Date.now() - 30 * DIA);
  const hace7 = new Date(Date.now() - 7 * DIA);
  const [empresa, almacenes, stock, productos, docs, ots, consumo, movs7, equipos] = await Promise.all([
    db.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true } }),
    db.almacen.findMany({
      where: { empresaId, activo: true },
      select: { id: true, nombre: true, codigo: true, tipo: true, padreId: true, obra: { select: { nombre: true } }, persona: { select: { nombre: true } } },
    }),
    db.stock.findMany({ where: { almacen: { empresaId }, cantidad: { gt: 0 } }, select: { almacenId: true, productoId: true, cantidad: true, ubicacion: { select: { codigo: true } } } }),
    db.producto.findMany({ where: { empresaId, activo: true }, select: { id: true, sku: true, nombre: true, udm: true, stockMin: true, precio: true } }),
    db.movimiento.findMany({
      where: { empresaId, legacyId: null, estado: { in: ["BORRADOR", "EN_REVISION", "LISTO"] } },
      select: {
        referencia: true, tipo: true, estado: true, createdAt: true, tipoOperacion: true,
        almacenOrigen: { select: { nombre: true } }, almacenDestino: { select: { nombre: true } },
        items: { select: { productoId: true, cantidad: true } },
      },
      orderBy: { createdAt: "asc" }, take: 300,
    }),
    db.ordenTrabajo.findMany({
      where: { empresaId, estado: { in: ["PENDIENTE", "LISTA"] } },
      select: { numero: true, estado: true, createdAt: true, enviadaEn: true, clienteNombre: true, almacen: { select: { nombre: true, persona: { select: { nombre: true } } } } },
      orderBy: { createdAt: "asc" }, take: 500,
    }),
    db.movimientoItem.groupBy({
      by: ["productoId"],
      where: { movimiento: { empresaId, tipo: "SALIDA", tipoOperacion: "LIQUIDACION_OT", estado: "HECHO", validadoEn: { gte: hace30 } } },
      _sum: { cantidad: true },
    }),
    db.movimiento.groupBy({ by: ["tipo"], where: { empresaId, legacyId: null, estado: "HECHO", validadoEn: { gte: hace7 } }, _count: { _all: true } }),
    db.equipo.groupBy({ by: ["almacenId"], where: { empresaId, almacenId: { not: null }, estado: { not: "DESPACHADO" } }, _count: { _all: true } }),
  ]);

  const almPorId = new Map(almacenes.map((a) => [a.id, a]));
  const prodPorId = new Map(productos.map((p) => [p.id, p]));
  const esCuadrilla = (a?: { tipo: string; padreId: string | null; persona: unknown }) => !!a && (a.tipo === "CONTRATISTA" || !!a.padreId || !!a.persona);
  const nombreAlm = (a?: { nombre: string; persona: { nombre: string } | null }) => a?.persona?.nombre ?? a?.nombre ?? "—";

  // Reservado: documentos en revisión/aprobados (origen) + liquidaciones en aprobación
  const reservadoPorProd = new Map<string, number>();
  for (const d of docs) if (d.estado !== "BORRADOR" && d.almacenOrigen) for (const i of d.items) reservadoPorProd.set(i.productoId, (reservadoPorProd.get(i.productoId) ?? 0) + i.cantidad);
  const otMat = await db.oTMaterial.groupBy({ by: ["productoId"], where: { ot: { empresaId, estado: "LISTA" } }, _sum: { cantidad: true } });
  for (const m of otMat) reservadoPorProd.set(m.productoId, (reservadoPorProd.get(m.productoId) ?? 0) + (m._sum.cantidad ?? 0));

  // Stock por producto (zonas vs cuadrillas) y por almacén
  const porProd = new Map<string, { zona: number; cuadrillas: number }>();
  const porAlm = new Map<string, number>();
  const retiroPorAlm = new Map<string, number>();
  for (const s of stock) {
    const a = almPorId.get(s.almacenId);
    const acc = porProd.get(s.productoId) ?? { zona: 0, cuadrillas: 0 };
    if (esCuadrilla(a)) acc.cuadrillas += s.cantidad; else acc.zona += s.cantidad;
    porProd.set(s.productoId, acc);
    porAlm.set(s.almacenId, (porAlm.get(s.almacenId) ?? 0) + s.cantidad);
    if (s.ubicacion.codigo === "RETIRO") retiroPorAlm.set(s.almacenId, (retiroPorAlm.get(s.almacenId) ?? 0) + s.cantidad);
  }
  const consumoDia = new Map(consumo.map((c) => [c.productoId, (c._sum.cantidad ?? 0) / 30]));
  const unidades = stock.reduce((t, s) => t + s.cantidad, 0);
  const reservado = [...reservadoPorProd.values()].reduce((t, x) => t + x, 0);
  const valor = stock.reduce((t, s) => t + s.cantidad * (prodPorId.get(s.productoId)?.precio ?? 0), 0);

  const lineasProd = productos.map((p) => {
    const st = porProd.get(p.id) ?? { zona: 0, cuadrillas: 0 };
    const res = reservadoPorProd.get(p.id) ?? 0;
    const total = st.zona + st.cuadrillas;
    const disp = Math.max(0, total - res);
    const cd = consumoDia.get(p.id) ?? 0;
    const cobertura = cd > 0 ? Math.floor(disp / cd) : null;
    return { p, total, zona: st.zona, cuadrillas: st.cuadrillas, res, disp, cd, cobertura };
  }).filter((l) => l.total > 0 || l.res > 0 || (l.p.stockMin ?? 0) > 0);
  const bajoMinimo = lineasProd.filter((l) => (l.p.stockMin ?? 0) > 0 && l.disp <= (l.p.stockMin ?? 0))
    .map((l) => ({ nombre: l.p.nombre, disponible: l.disp, minimo: l.p.stockMin ?? 0 }));

  const tecnicos = almacenes.filter((a) => esCuadrilla(a)).map((a) => ({
    nombre: nombreAlm(a), unidades: porAlm.get(a.id) ?? 0,
    series: equipos.find((e) => e.almacenId === a.id)?._count._all ?? 0,
  })).sort((a, b) => b.unidades - a.unidades);
  const retiros = [...retiroPorAlm.entries()].map(([id, u]) => ({ tecnico: nombreAlm(almPorId.get(id)), unidades: u })).sort((a, b) => b.unidades - a.unidades);

  const docsPend = docs.filter((d) => d.estado !== "BORRADOR");
  const otsPorLlenar = ots.filter((o) => o.estado === "PENDIENTE");
  const otsAprob = ots.filter((o) => o.estado === "LISTA");
  const ESTADO: Record<string, string> = { BORRADOR: "borrador", EN_REVISION: "en revisión", LISTO: "aprobado" };
  const CLASE: Record<string, string> = { ENTRADA: "recepción", TRANSFERENCIA: "transferencia", SALIDA: "salida", AJUSTE: "ajuste" };

  const zonas = almacenes.filter((a) => !esCuadrilla(a));
  const txt: string[] = [];
  txt.push(`EMPRESA: ${empresa?.nombre ?? "—"}`);
  txt.push(`\n=== RESUMEN ===\n- ${n(unidades)} unidades físicas en ${almacenes.length} almacenes (${zonas.length} de zona, ${tecnicos.length} de técnicos/cuadrillas)\n- ${n(reservado)} unidades reservadas por documentos/liquidaciones pendientes\n- Valor aproximado del stock: S/ ${n(Math.round(valor))}\n- ${bajoMinimo.length} productos en o bajo su mínimo\n- Documentos pendientes de validar: ${docsPend.length} · borradores: ${docs.length - docsPend.length}\n- Liquidaciones por llenar: ${otsPorLlenar.length} · en aprobación: ${otsAprob.length}\n- Movimientos validados últimos 7 días: ${movs7.map((m) => `${m._count._all} ${CLASE[m.tipo] ?? m.tipo}`).join(", ") || "ninguno"}`);
  txt.push(`\n=== ALMACENES DE ZONA ===\n${zonas.map((a) => `- ${a.nombre} (${a.codigo ?? "—"}, proyecto ${a.obra.nombre}): ${n(porAlm.get(a.id) ?? 0)} und, ${tecnicos.length ? almacenes.filter((x) => x.padreId === a.id).length : 0} cuadrillas a cargo`).join("\n") || "- (ninguno)"}`);
  txt.push(`\n=== STOCK POR PRODUCTO (total · en zonas · en cuadrillas · reservado · disponible · consumo/día en liquidaciones · días de cobertura) ===\n${lineasProd.slice(0, 80).map((l) =>
    `- ${l.p.sku} | ${l.p.nombre}: ${n(l.total)} ${l.p.udm ?? "und"} · zonas ${n(l.zona)} · cuadrillas ${n(l.cuadrillas)} · reservado ${n(l.res)} · disponible ${n(l.disp)}${l.p.stockMin ? ` · mínimo ${l.p.stockMin}` : ""}${l.cd > 0 ? ` · consumo ${l.cd.toFixed(1)}/día · cobertura ~${l.cobertura} días` : ""}`).join("\n") || "- (sin stock)"}`);
  if (bajoMinimo.length) txt.push(`\n=== EN O BAJO EL MÍNIMO ===\n${bajoMinimo.map((b) => `- ${b.nombre}: disponible ${n(b.disponible)} / mínimo ${b.minimo}`).join("\n")}`);
  txt.push(`\n=== TÉCNICOS / CUADRILLAS (unidades en su almacén · equipos con serie) ===\n${tecnicos.slice(0, 40).map((t) => `- ${t.nombre}: ${n(t.unidades)} und · ${t.series} equipos`).join("\n") || "- (ninguno)"}`);
  if (retiros.length) txt.push(`\n=== EQUIPOS RETIRADOS A CLIENTES, PENDIENTES DE DEVOLVER (ubicación RETIRO) ===\n${retiros.map((r) => `- ${r.tecnico}: ${r.unidades} und`).join("\n")}`);
  if (docsPend.length) txt.push(`\n=== DOCUMENTOS PENDIENTES DE VALIDAR (más antiguos primero) ===\n${docsPend.slice(0, 20).map((d) => `- ${d.referencia ?? "—"} · ${CLASE[d.tipo]} ${ESTADO[d.estado]} · ${d.almacenOrigen?.nombre ?? "—"} → ${d.almacenDestino?.nombre ?? "—"} · hace ${dias(d.createdAt)} días`).join("\n")}`);
  if (otsAprob.length) txt.push(`\n=== LIQUIDACIONES EN APROBACIÓN (logística debe revisar contra el acta) ===\n${otsAprob.slice(0, 20).map((o) => `- SOT ${o.numero} · ${nombreAlm(o.almacen)} · enviada hace ${dias(o.enviadaEn)} días`).join("\n")}`);
  if (otsPorLlenar.length) {
    const porTec = new Map<string, number>();
    for (const o of otsPorLlenar) porTec.set(nombreAlm(o.almacen), (porTec.get(nombreAlm(o.almacen)) ?? 0) + 1);
    txt.push(`\n=== SOT POR LLENAR (por técnico) ===\n${[...porTec.entries()].sort((a, b) => b[1] - a[1]).map(([t, c]) => `- ${t}: ${c}`).join("\n")}\n- La más antigua: SOT ${otsPorLlenar[0].numero}, cargada hace ${dias(otsPorLlenar[0].createdAt)} días`);
  }

  return {
    texto: txt.join("\n"),
    datos: {
      unidades, reservado, productos: productos.length, bajoMinimo,
      docsPendientes: docsPend.length, otsPorLlenar: otsPorLlenar.length, otsEnAprobacion: otsAprob.length, tecnicos, retiros,
    },
  };
}
