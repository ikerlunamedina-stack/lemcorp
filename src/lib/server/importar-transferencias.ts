// Importación masiva de transferencias desde el Excel de operaciones (Nº Operación, almacén origen/destino, SKU, cantidad, serie…).
// Revisa CONTRA EL STOCK REAL del sistema nuevo (no contra los datos del sistema anterior):
//   - el almacén de origen y el de destino existen en la empresa (por código, nombre o, para el destino, DNI/nombre del técnico);
//   - cada producto existe (por SKU) y hay DISPONIBLE suficiente en la ubicación de origen (físico − reservado), contando lo
//     que ya piden las operaciones anteriores del mismo Excel;
//   - cada serie existe, está en ESE almacén/ubicación de origen, está disponible y no está reservada en otro documento.
// Lo que no cumple se marca y NO se incluye. Al confirmar se crean transferencias en BORRADOR (el stock solo se mueve al validar).
import type { TipoOperacion } from "@prisma/client";
import { db } from "@/lib/db";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { registrar } from "@/lib/server/auditoria";
import { crearDocumento, exigirMismaZona } from "@/lib/server/documentos";
import { exigirPermisoDocumento } from "@/app/api/v1/documentos/esquema";
import { ErrorNegocio } from "@/lib/server/inventario";
import { reservasPorUbicacion, seriesReservadas } from "@/lib/server/reservas";
import { normalizarNombre } from "@/lib/normalizar";

export interface ItemExcel { sku: string; producto: string; cantidad: number; series: string[]; requiereSerie: boolean }
export interface OperacionExcel {
  nOperacion: string; flujo: string; tipoOperacion: string;
  almacenOrigen: string; ubicacionOrigen: string; almacenDestino: string; ubicacionDestino: string;
  razonSocialDestino: string; rucDniDestino: string; tecnico: string;
  guiaRemision: string; fechaTraslado: number | null; observaciones: string;
  items: ItemExcel[];
}

export type EstadoLinea =
  | "ok" | "sin_sku" | "sin_cantidad" | "producto_no_existe" | "sin_stock"
  | "falta_serie" | "sobran_series" | "serie_no_existe" | "serie_otro_almacen" | "serie_no_disponible" | "serie_reservada" | "serie_repetida";

export interface LineaRevisada {
  sku: string; producto: string; cantidad: number; series: string[]; requiereSerie: boolean;
  productoId: string | null; disponible: number | null;
  estado: EstadoLinea; detalle: string | null;
  /** Series con problema (para resaltarlas) */
  seriesMal: string[];
}

export interface OperacionRevisada {
  nOperacion: string;
  /** null = se puede crear (con las líneas OK) */
  error: string | null;
  origen: { id: string; nombre: string; ubicacion: string } | null;
  destino: { id: string; nombre: string; ubicacion: string } | null;
  tipoOperacion: TipoOperacion | null;
  guia: string; fechaTraslado: string | null;
  lineas: LineaRevisada[];
  lineasOk: number;
}

const OPS_TRANSFERENCIA: TipoOperacion[] = ["CONSIGNACION_ENTREGADA", "DEVOLUCION_CONTRATA", "ENTRE_ALMACENES", "ENTRE_CONTRATAS"];
const norm = (s: string) => normalizarNombre(s ?? "");
const normSerie = (s: string) => s.trim().toUpperCase();

/** "Consignación Entregada" → CONSIGNACION_ENTREGADA (null si no se reconoce). */
function tipoDeTexto(t: string): TipoOperacion | null {
  const n = norm(t).replace(/ /g, "_");
  if (OPS_TRANSFERENCIA.includes(n as TipoOperacion)) return n as TipoOperacion;
  if (n.includes("DEVOLUCION")) return "DEVOLUCION_CONTRATA";
  if (n.includes("ENTREGAD")) return "CONSIGNACION_ENTREGADA";
  if (n.includes("ENTRE_CONTRATAS")) return "ENTRE_CONTRATAS";
  if (n.includes("ENTRE_ALMACENES") || n.includes("INTERNA")) return "ENTRE_ALMACENES";
  return null;
}

type AlmacenInfo = {
  id: string; nombre: string; nombreNorm: string; codigo: string | null; padreId: string | null; esTecnico: boolean;
  ubicaciones: { id: string; codigo: string; ruta: string; principal: boolean }[];
};

/** Revisa las operaciones del Excel contra el stock real de la empresa del usuario. No escribe nada. */
export async function revisarImportacion(u: UsuarioSesion, ops: OperacionExcel[]): Promise<OperacionRevisada[]> {
  const empresaId = u.empresaId;
  const [almacenesDb, personas, productos] = await Promise.all([
    db.almacen.findMany({
      where: { empresaId, activo: true, obra: { activo: true } },
      select: {
        id: true, nombre: true, nombreNorm: true, codigo: true, padreId: true, persona: { select: { id: true } },
        ubicaciones: { where: { activo: true }, select: { id: true, codigo: true, ruta: true, principal: true } },
      },
    }),
    db.persona.findMany({ where: { empresaId, activo: true, almacenId: { not: null } }, select: { nombreNorm: true, documento: true, almacenId: true } }),
    db.producto.findMany({ where: { empresaId, activo: true }, select: { id: true, sku: true, nombre: true, requiereSerie: true } }),
  ]);
  const almacenes: AlmacenInfo[] = almacenesDb.map((a) => ({ ...a, esTecnico: !!a.padreId || !!a.persona }));
  const almPorId = new Map(almacenes.map((a) => [a.id, a]));
  const prodPorSku = new Map(productos.map((p) => [p.sku.trim().toUpperCase(), p]));

  /** Almacén por código, nombre o ruta de ubicación ("HUB01/STOCK") */
  const buscarAlmacen = (texto: string, ubic: string): AlmacenInfo | undefined => {
    const n = norm(texto), c = texto.trim().toUpperCase();
    if (n) {
      const a = almacenes.find((x) => x.codigo?.toUpperCase() === c) ?? almacenes.find((x) => x.nombreNorm === n) ?? almacenes.find((x) => norm(x.nombre) === n);
      if (a) return a;
    }
    const pref = ubic.split("/")[0]?.trim().toUpperCase();
    return pref ? almacenes.find((x) => x.codigo?.toUpperCase() === pref) : undefined;
  };
  /** Destino: además, el almacén del técnico por DNI o por nombre */
  const buscarDestino = (op: OperacionExcel) => {
    const a = buscarAlmacen(op.almacenDestino, op.ubicacionDestino);
    if (a) return a;
    const dni = op.rucDniDestino.replace(/\D/g, "");
    const p = (dni && personas.find((x) => x.documento?.replace(/\D/g, "") === dni))
      || personas.find((x) => x.nombreNorm === norm(op.tecnico) && !!norm(op.tecnico))
      || personas.find((x) => x.nombreNorm === norm(op.razonSocialDestino) && !!norm(op.razonSocialDestino));
    return p?.almacenId ? almPorId.get(p.almacenId) : undefined;
  };
  const ubicacionDe = (a: AlmacenInfo, texto: string) => {
    const t = texto.trim().toUpperCase();
    const cod = t.includes("/") ? t.split("/").pop()! : t;
    return (t && (a.ubicaciones.find((x) => x.ruta.toUpperCase() === t) ?? a.ubicaciones.find((x) => x.codigo.toUpperCase() === cod)))
      || a.ubicaciones.find((x) => x.principal);
  };

  // Datos de stock por almacén de origen (se cargan una vez por almacén)
  const cache = new Map<string, { fisico: Map<string, number>; reservado: Map<string, number>; seriesOcupadas: Set<string> }>();
  const datosOrigen = async (almacenId: string) => {
    let d = cache.get(almacenId);
    if (!d) {
      const [stock, reservado, ocupadas] = await Promise.all([
        db.stock.findMany({ where: { almacenId }, select: { ubicacionId: true, productoId: true, cantidad: true } }),
        reservasPorUbicacion(db, almacenId),
        seriesReservadas(db, almacenId),
      ]);
      d = { fisico: new Map(stock.map((s) => [`${s.ubicacionId}|${s.productoId}`, s.cantidad])), reservado, seriesOcupadas: new Set([...ocupadas].map(normSerie)) };
      cache.set(almacenId, d);
    }
    return d;
  };

  // Equipos de todas las series del Excel (una sola consulta)
  const todasSeries = [...new Set(ops.flatMap((o) => o.items.flatMap((i) => i.series.map(normSerie))))];
  const equipos = todasSeries.length
    ? await db.equipo.findMany({
      where: { empresaId, serie: { in: todasSeries, mode: "insensitive" } },
      select: { serie: true, productoId: true, estado: true, almacenId: true, ubicacionId: true, almacen: { select: { nombre: true } } },
    })
    : [];
  const eqPorSerie = new Map(equipos.map((e) => [normSerie(e.serie), e]));

  // Ya importadas antes (mismo Nº de operación guardado en el documento y sin cancelar)
  const numeros = [...new Set(ops.map((o) => o.nOperacion.trim()).filter(Boolean))];
  const previas = numeros.length
    ? await db.movimiento.findMany({
      where: { empresaId, tipo: "TRANSFERENCIA", numeroPedido: { in: numeros }, estado: { not: "CANCELADO" }, legacyId: null },
      select: { numeroPedido: true, referencia: true },
    })
    : [];
  const previaDe = new Map(previas.map((p) => [p.numeroPedido!, p.referencia]));

  const usado = new Map<string, number>(); // "ubicacionId|productoId" → lo que ya piden operaciones anteriores del Excel
  const seriesUsadas = new Set<string>();
  const salida: OperacionRevisada[] = [];

  for (const op of ops) {
    const r: OperacionRevisada = {
      nOperacion: op.nOperacion, error: null, origen: null, destino: null, tipoOperacion: null,
      guia: op.guiaRemision, fechaTraslado: op.fechaTraslado ? new Date(op.fechaTraslado).toISOString() : null, lineas: [], lineasOk: 0,
    };
    salida.push(r);
    const lineasSinRevisar = () => op.items.map((i): LineaRevisada => ({
      sku: i.sku, producto: i.producto, cantidad: i.cantidad, series: i.series, requiereSerie: i.requiereSerie,
      productoId: null, disponible: null, estado: "ok", detalle: null, seriesMal: [],
    }));

    const origen = buscarAlmacen(op.almacenOrigen, op.ubicacionOrigen);
    const destino = buscarDestino(op);
    const ubO = origen && ubicacionDe(origen, op.ubicacionOrigen);
    const ubD = destino && ubicacionDe(destino, op.ubicacionDestino);
    if (origen && ubO) r.origen = { id: origen.id, nombre: origen.nombre, ubicacion: ubO.ruta };
    if (destino && ubD) r.destino = { id: destino.id, nombre: destino.nombre, ubicacion: ubD.ruta };

    const tipoTexto = tipoDeTexto(op.tipoOperacion);
    r.tipoOperacion = tipoTexto ?? (destino?.esTecnico && !origen?.esTecnico ? "CONSIGNACION_ENTREGADA" : origen?.esTecnico && !destino?.esTecnico ? "DEVOLUCION_CONTRATA" : "ENTRE_ALMACENES");

    const flujo = (op.flujo || "INT").toUpperCase();
    if (flujo !== "INT") r.error = `Es una operación ${flujo === "IN" ? "de entrada" : "de salida"}, no una transferencia`;
    else if (previaDe.has(op.nOperacion.trim())) r.error = `Ya se importó antes (${previaDe.get(op.nOperacion.trim()) ?? "documento"})`;
    else if (!origen) r.error = `No existe el almacén de origen «${op.almacenOrigen || op.ubicacionOrigen || "vacío"}» en tu empresa`;
    else if (!destino) r.error = `No existe el almacén de destino «${op.almacenDestino || op.tecnico || "vacío"}» en tu empresa`;
    else if (!ubO) r.error = `«${origen.nombre}» no tiene ubicación principal`;
    else if (!ubD) r.error = `«${destino.nombre}» no tiene ubicación principal`;
    else if (ubO.id === ubD.id) r.error = "Origen y destino son la misma ubicación";
    if (!r.error && origen && destino) {
      try {
        exigirMismaZona(r.tipoOperacion, origen, destino);
        exigirPermisoDocumento(u, "TRANSFERENCIA", { almacenOrigenId: origen.id, almacenDestinoId: destino.id });
      } catch (e) {
        r.error = e instanceof Error ? e.message : String(e);
      }
    }
    if (r.error || !origen || !ubO) { r.lineas = lineasSinRevisar(); continue; }

    const st = await datosOrigen(origen.id);
    for (const it of op.items) {
      const series = it.series.map(normSerie).filter(Boolean);
      const l: LineaRevisada = {
        sku: it.sku, producto: it.producto, cantidad: it.cantidad, series, requiereSerie: it.requiereSerie,
        productoId: null, disponible: null, estado: "ok", detalle: null, seriesMal: [],
      };
      r.lineas.push(l);
      const p = prodPorSku.get(it.sku.trim().toUpperCase());
      if (!it.sku && !it.producto) { l.estado = "sin_sku"; l.detalle = "Sin SKU"; continue; }
      if (!Number.isInteger(it.cantidad) || it.cantidad <= 0) { l.estado = "sin_cantidad"; l.detalle = "Cantidad vacía o no válida"; continue; }
      if (!p) { l.estado = "producto_no_existe"; l.detalle = `El SKU ${it.sku || "(vacío)"} no está en tus Productos`; continue; }
      l.productoId = p.id;
      l.producto = p.nombre;
      l.requiereSerie = p.requiereSerie || series.length > 0;

      const k = `${ubO.id}|${p.id}`;
      const disponible = (st.fisico.get(k) ?? 0) - (st.reservado.get(k) ?? 0) - (usado.get(k) ?? 0);
      l.disponible = Math.max(0, disponible);
      if (it.cantidad > disponible) {
        l.estado = "sin_stock";
        l.detalle = disponible <= 0
          ? `No tienes este producto disponible en ${ubO.ruta}`
          : `Solo hay ${disponible} disponible(s) en ${ubO.ruta}; pides ${it.cantidad}`;
        continue;
      }

      if (l.requiereSerie) {
        if (series.length < it.cantidad) { l.estado = "falta_serie"; l.detalle = `Faltan ${it.cantidad - series.length} serie(s)`; continue; }
        if (series.length > it.cantidad) { l.estado = "sobran_series"; l.detalle = `Hay ${series.length - it.cantidad} serie(s) de más`; continue; }
        const problemas: { estado: EstadoLinea; serie: string; texto: string }[] = [];
        const vistasLinea = new Set<string>();
        for (const s of series) {
          const eq = eqPorSerie.get(s);
          if (seriesUsadas.has(s) || vistasLinea.has(s)) problemas.push({ estado: "serie_repetida", serie: s, texto: `La serie ${s} está repetida en el Excel` });
          else if (!eq) problemas.push({ estado: "serie_no_existe", serie: s, texto: `La serie ${s} no está registrada: recíbela primero con una recepción` });
          else if (eq.almacenId !== origen.id) problemas.push({ estado: "serie_otro_almacen", serie: s, texto: `La serie ${s} no está en ${origen.nombre}${eq.almacen ? ` (está en ${eq.almacen.nombre})` : ""}` });
          else if (eq.ubicacionId && eq.ubicacionId !== ubO.id) problemas.push({ estado: "serie_otro_almacen", serie: s, texto: `La serie ${s} está en otra ubicación de ${origen.nombre}, no en ${ubO.ruta}` });
          else if (eq.productoId && eq.productoId !== p.id) problemas.push({ estado: "serie_otro_almacen", serie: s, texto: `La serie ${s} es de otro producto` });
          else if (eq.estado !== "DISPONIBLE") problemas.push({ estado: "serie_no_disponible", serie: s, texto: `La serie ${s} no está disponible (${eq.estado.toLowerCase().replace("_", " ")})` });
          else if (st.seriesOcupadas.has(s)) problemas.push({ estado: "serie_reservada", serie: s, texto: `La serie ${s} ya está en otro documento pendiente` });
          vistasLinea.add(s);
        }
        if (problemas.length) {
          l.estado = problemas[0].estado;
          l.seriesMal = problemas.map((x) => x.serie);
          l.detalle = problemas.length === 1 ? problemas[0].texto : `${problemas[0].texto} (y ${problemas.length - 1} serie(s) más con problema)`;
          continue;
        }
        for (const s of series) seriesUsadas.add(s);
      }
      usado.set(k, (usado.get(k) ?? 0) + it.cantidad);
      r.lineasOk++;
    }
    if (!r.error && r.lineasOk === 0) r.error = "Ninguna línea se puede transferir";
  }
  return salida;
}

/**
 * Vuelve a revisar (el stock pudo cambiar) y crea en BORRADOR una transferencia por cada operación válida, solo con sus líneas OK.
 * Guarda el Nº de operación del Excel en "Nº de pedido" para no importarla dos veces.
 */
export async function crearDesdeImportacion(u: UsuarioSesion, ops: OperacionExcel[]) {
  const revisadas = await revisarImportacion(u, ops);
  const creados: { nOperacion: string; id: string; referencia: string | null; lineas: number }[] = [];
  const fallidos: { nOperacion: string; error: string }[] = [];
  for (const r of revisadas) {
    if (r.error || !r.origen || !r.destino || !r.tipoOperacion) { fallidos.push({ nOperacion: r.nOperacion, error: r.error ?? "No se puede crear" }); continue; }
    const lineas = r.lineas.filter((l) => l.estado === "ok" && l.productoId);
    if (lineas.length > 500) { fallidos.push({ nOperacion: r.nOperacion, error: "Tiene más de 500 líneas" }); continue; }
    const [origen, destino] = await Promise.all([
      db.ubicacion.findFirst({ where: { almacenId: r.origen.id, ruta: r.origen.ubicacion }, select: { id: true } }),
      db.ubicacion.findFirst({ where: { almacenId: r.destino.id, ruta: r.destino.ubicacion }, select: { id: true } }),
    ]);
    try {
      const doc = await crearDocumento({
        empresaId: u.empresaId, tipo: "TRANSFERENCIA", tipoOperacion: r.tipoOperacion,
        almacenOrigenId: r.origen.id, almacenDestinoId: r.destino.id,
        ubicacionOrigenId: origen?.id ?? null, ubicacionDestinoId: destino?.id ?? null,
        numeroPedido: r.nOperacion.slice(0, 60) || undefined,
        documento: r.guia.slice(0, 60) || undefined,
        fechaTraslado: r.fechaTraslado ? new Date(r.fechaTraslado) : null,
        observacion: `Importada desde Excel (operación ${r.nOperacion})`.slice(0, 1000),
        usuario: u.nombre,
        items: lineas.map((l) => ({ productoId: l.productoId!, cantidad: l.cantidad, series: l.requiereSerie ? l.series : [] })),
      });
      creados.push({ nOperacion: r.nOperacion, id: doc.id, referencia: doc.referencia, lineas: lineas.length });
      await registrar(u, "Creó", "Transferencia", { id: doc.id, ref: doc.referencia, detalle: `Importada desde Excel (operación ${r.nOperacion})` });
    } catch (e) {
      fallidos.push({ nOperacion: r.nOperacion, error: e instanceof ErrorNegocio || e instanceof Error ? e.message : String(e) });
    }
  }
  return { creados, fallidos };
}
