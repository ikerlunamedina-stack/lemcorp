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
import { crearAlmacen, crearObra, crearPersona, ErrorNegocio, normalizarCodigo } from "@/lib/server/inventario";
import { importarProductos } from "@/lib/server/productos";
import { reservasPorUbicacion, seriesReservadas } from "@/lib/server/reservas";
import { limpiarNombre, normalizarNombre } from "@/lib/normalizar";
import { dniValido, limpiarDni } from "@/lib/dni";
import { requiereSeriePorNombre } from "@/lib/types";

export interface ItemExcel { sku: string; producto: string; cantidad: number; series: string[]; requiereSerie: boolean; unidad?: string; precioUnitario?: number }
export interface OperacionExcel {
  nOperacion: string; flujo: string; tipoOperacion: string; proyectoMacro?: string;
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

/** Lo que el Excel menciona y no existe en la empresa (el ADMIN lo puede crear de una vez). */
export interface Faltantes {
  /** Almacenes de zona (origen, o destino que no es de un técnico) */
  almacenes: { nombre: string; codigo: string; proyecto: string }[];
  /** Técnicos con su almacén móvil dentro de la zona de origen (o técnicos que ya existen pero sin almacén) */
  tecnicos: { nombre: string; dni: string; almacen: string; codigo: string; zona: string; zonaCodigo: string; yaExiste: boolean }[];
  productos: { sku: string; nombre: string; udm: string; precio: number | null; requiereSerie: boolean }[];
}

const prefijoUbic = (u: string) => (u.split("/")[0] ?? "").trim().toUpperCase();

/** Revisa las operaciones del Excel contra el stock real de la empresa del usuario. No escribe nada. */
export async function revisarImportacion(u: UsuarioSesion, ops: OperacionExcel[]): Promise<{ operaciones: OperacionRevisada[]; faltantes: Faltantes }> {
  const empresaId = u.empresaId;
  const [almacenesDb, personas, productos] = await Promise.all([
    db.almacen.findMany({
      where: { empresaId, activo: true, obra: { activo: true } },
      select: {
        id: true, nombre: true, nombreNorm: true, codigo: true, padreId: true, persona: { select: { id: true } },
        ubicaciones: { where: { activo: true }, select: { id: true, codigo: true, ruta: true, principal: true } },
      },
    }),
    db.persona.findMany({ where: { empresaId, activo: true }, select: { nombreNorm: true, documento: true, almacenId: true } }),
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
  /** Técnico del destino por DNI o por nombre (tenga o no almacén) */
  const personaDestino = (op: OperacionExcel) => {
    const dni = limpiarDni(op.rucDniDestino);
    return (dni && personas.find((x) => limpiarDni(x.documento) === dni))
      || personas.find((x) => x.nombreNorm === norm(op.tecnico) && !!norm(op.tecnico))
      || personas.find((x) => x.nombreNorm === norm(op.razonSocialDestino) && !!norm(op.razonSocialDestino));
  };
  /** Destino: además, el almacén del técnico por DNI o por nombre */
  const buscarDestino = (op: OperacionExcel) => {
    const a = buscarAlmacen(op.almacenDestino, op.ubicacionDestino);
    if (a) return a;
    const p = personaDestino(op);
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

  // ── Lo que falta crear (solo operaciones INT) ──
  const faltantes: Faltantes = { almacenes: [], tecnicos: [], productos: [] };
  const vistoF = new Set<string>();
  for (const op of ops) {
    if ((op.flujo || "INT").toUpperCase() !== "INT") continue;
    const origen = buscarAlmacen(op.almacenOrigen, op.ubicacionOrigen);
    const zonaNombre = limpiarNombre(op.almacenOrigen) || prefijoUbic(op.ubicacionOrigen);
    const zonaCodigo = prefijoUbic(op.ubicacionOrigen);
    if (!origen && zonaNombre && !vistoF.has(`A|${norm(zonaNombre)}`)) {
      vistoF.add(`A|${norm(zonaNombre)}`);
      faltantes.almacenes.push({ nombre: zonaNombre, codigo: zonaCodigo, proyecto: limpiarNombre(op.proyectoMacro ?? "") });
    }
    if (!buscarDestino(op)) {
      const dni = limpiarDni(op.rucDniDestino);
      const nombreTec = limpiarNombre(op.razonSocialDestino) || limpiarNombre(op.tecnico.replace(/^[,\s]+|[,\s]+$/g, ""));
      const esTecnico = (dni && dniValido(dni)) || tipoDeTexto(op.tipoOperacion) === "CONSIGNACION_ENTREGADA";
      const almNombre = limpiarNombre(op.almacenDestino) || nombreTec;
      if (esTecnico && nombreTec) {
        const clave = `T|${dni || norm(nombreTec)}`;
        if (!vistoF.has(clave)) {
          vistoF.add(clave);
          faltantes.tecnicos.push({
            nombre: nombreTec, dni: dni && dniValido(dni) ? dni : "", almacen: almNombre, codigo: prefijoUbic(op.ubicacionDestino),
            zona: origen?.nombre ?? zonaNombre, zonaCodigo: origen?.codigo ?? zonaCodigo, yaExiste: !!personaDestino(op),
          });
        }
      } else if (almNombre && !vistoF.has(`A|${norm(almNombre)}`)) {
        vistoF.add(`A|${norm(almNombre)}`);
        faltantes.almacenes.push({ nombre: almNombre, codigo: prefijoUbic(op.ubicacionDestino), proyecto: limpiarNombre(op.proyectoMacro ?? "") });
      }
    }
    for (const it of op.items) {
      const sku = it.sku.trim().toUpperCase();
      if (!sku || prodPorSku.has(sku) || vistoF.has(`P|${sku}`) || !limpiarNombre(it.producto)) continue;
      vistoF.add(`P|${sku}`);
      faltantes.productos.push({
        sku, nombre: limpiarNombre(it.producto), udm: limpiarNombre(it.unidad ?? ""), precio: it.precioUnitario && it.precioUnitario > 0 ? it.precioUnitario : null,
        requiereSerie: it.series.length > 0 || requiereSeriePorNombre(it.producto),
      });
    }
  }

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
  return { operaciones: salida, faltantes };
}

/**
 * Vuelve a revisar (el stock pudo cambiar) y crea en BORRADOR una transferencia por cada operación válida, solo con sus líneas OK.
 * Guarda el Nº de operación del Excel en "Nº de pedido" para no importarla dos veces.
 */
export async function crearDesdeImportacion(u: UsuarioSesion, ops: OperacionExcel[]) {
  const { operaciones: revisadas } = await revisarImportacion(u, ops);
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

/**
 * Crea de una vez lo que el Excel menciona y no existe (SOLO ADMIN): almacenes de zona, productos y técnicos con su almacén
 * móvil dentro de la zona de origen. No crea stock ni series: el material entra siempre por una recepción.
 */
export async function crearFaltantes(u: UsuarioSesion, ops: OperacionExcel[]) {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador puede crear almacenes, técnicos y productos desde el Excel", 403);
  const { faltantes } = await revisarImportacion(u, ops);
  const empresaId = u.empresaId;
  const creados = { almacenes: 0, tecnicos: 0, productos: 0 };
  const errores: string[] = [];
  const codigoLibre = async (codigo: string) =>
    codigo && normalizarCodigo(codigo).length >= 2 && !(await db.almacen.findFirst({ where: { empresaId, codigo: normalizarCodigo(codigo) }, select: { id: true } }))
      ? codigo : undefined;

  // Proyecto donde van los almacenes nuevos: el del Excel (Proyecto Macro) si existe; si no, el primero; si no hay ninguno, se crea
  const obraPara = async (proyecto: string) => {
    const obras = await db.obra.findMany({ where: { empresaId, activo: true }, orderBy: { createdAt: "asc" } });
    const o = obras.find((x) => x.nombreNorm === normalizarNombre(proyecto)) ?? obras[0];
    if (o) return o;
    const nueva = await crearObra({ empresaId, nombre: proyecto || "PRINCIPAL" });
    await registrar(u, "Creó", "Proyecto", { id: nueva.id, ref: nueva.nombre, detalle: "Desde la importación de transferencias" });
    return nueva;
  };

  for (const a of faltantes.almacenes) {
    try {
      const obra = await obraPara(a.proyecto);
      const alm = await crearAlmacen({ empresaId, obraId: obra.id, nombre: a.nombre, tipo: "PRINCIPAL", codigo: await codigoLibre(a.codigo) });
      creados.almacenes++;
      await registrar(u, "Creó", "Almacén", { id: alm.id, ref: alm.codigo ?? alm.nombre, detalle: "Desde la importación de transferencias" });
    } catch (e) { errores.push(`Almacén ${a.nombre}: ${e instanceof Error ? e.message : String(e)}`); }
  }

  if (faltantes.productos.length) {
    const r = await importarProductos(empresaId, faltantes.productos.map((p) => ({
      sku: p.sku, nombre: p.nombre, udm: p.udm || null, precio: p.precio, requiereSerie: p.requiereSerie,
    })));
    creados.productos = r.creados;
    for (const e of r.errores) errores.push(`Producto ${e.sku}: ${e.error}`);
    if (r.creados) await registrar(u, "Importó", "Producto", { detalle: `${r.creados} producto(s) nuevos desde la importación de transferencias` });
  }

  for (const t of faltantes.tecnicos) {
    try {
      const zona = await db.almacen.findFirst({
        where: { empresaId, activo: true, padreId: null, OR: [...(t.zonaCodigo ? [{ codigo: normalizarCodigo(t.zonaCodigo) }] : []), { nombreNorm: normalizarNombre(t.zona) }] },
      });
      if (!zona) throw new ErrorNegocio(`no existe su zona «${t.zona}»`);
      const persona = (t.dni && (await db.persona.findFirst({ where: { empresaId, documento: t.dni } })))
        || (await db.persona.findFirst({ where: { empresaId, nombreNorm: normalizarNombre(t.nombre) } }))
        || (await crearPersona({ empresaId, nombre: t.nombre, documento: t.dni || undefined }));
      if (!persona.activo) throw new ErrorNegocio(`${persona.nombre} está dado de baja`);
      if (persona.almacenId) continue;
      if (t.dni && !persona.documento) await db.persona.update({ where: { id: persona.id }, data: { documento: t.dni } }).catch(() => {});
      const alm = await crearAlmacen({
        empresaId, obraId: zona.obraId, nombre: t.almacen || persona.nombre, tipo: "CONTRATISTA", codigo: await codigoLibre(t.codigo),
        ruc: t.dni || undefined, razonSocial: persona.nombre, padreId: zona.id,
      });
      await db.persona.update({ where: { id: persona.id }, data: { almacenId: alm.id } });
      creados.tecnicos++;
      await registrar(u, "Creó", "Técnico", { id: persona.id, ref: persona.nombre, detalle: `Con su almacén ${alm.codigo} en ${zona.nombre}, desde la importación de transferencias` });
    } catch (e) { errores.push(`Técnico ${t.nombre}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return { creados, errores };
}
