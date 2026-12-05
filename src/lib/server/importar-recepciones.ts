// Importación masiva de UNA recepción (guía SUNAT en PDF o Excel de stock) al sistema nuevo.
// Antes, el botón «Importar» de Recepciones abría la pantalla del sistema anterior, que guardaba en los datos antiguos
// (blob) y no creaba nada en Recepciones: el dueño subía el archivo y «después no deja hacer nada más».
// Ahora el archivo se lee con los lectores de siempre (/api/import-recepcion-pdf, /api/import-stock-excel: solo leen) y aquí
// se revisa CONTRA EL CATÁLOGO Y EL STOCK REAL:
//   - el almacén de destino es un almacén de la empresa (no el stock de un técnico);
//   - cada SKU existe en Maestros → Productos (aquí NO se crean productos: decisión del dueño);
//   - cantidad entera > 0; si el producto lleva serie, tantas series como cantidad;
//   - cada serie no está repetida en el archivo, no está ya dentro de un almacén, no es de otro producto
//     y no está puesta en otra recepción pendiente;
//   - la guía no está ya en otra recepción (que no esté cancelada).
// Lo que no cumple se marca y NO se incluye. Al confirmar se crea UNA recepción en BORRADOR (el stock se mueve al validar).
import type { TipoOperacion } from "@prisma/client";
import { db } from "@/lib/db";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { registrar } from "@/lib/server/auditoria";
import { crearDocumento } from "@/lib/server/documentos";
import { exigirPermisoDocumento } from "@/app/api/v1/documentos/esquema";
import { ErrorNegocio } from "@/lib/server/inventario";
import { normalizarNombre } from "@/lib/normalizar";

export interface LineaArchivo { sku: string; producto: string; cantidad: number; series: string[]; unidad?: string }
export interface RecepcionArchivo {
  origen: "pdf" | "excel";
  guia: string;
  /** dd/mm/aaaa (guía SUNAT) o aaaa-mm-dd */
  fechaTraslado: string;
  rucRemitente: string;
  nombreRemitente: string;
  /** Almacén que trae el archivo (columna Almacen del Excel), para sugerir el destino */
  almacenTexto: string;
  lineas: LineaArchivo[];
}
export const OPERACIONES_RECEPCION = ["CONSIGNACION_RECIBIDA", "COMPRA", "REGULARIZACION"] as const;
export interface OpcionesRecepcion { almacenId?: string | null; tipoOperacion?: (typeof OPERACIONES_RECEPCION)[number] | null; socioId?: string | null }

export type EstadoLineaRecepcion =
  | "ok" | "sin_sku" | "sin_cantidad" | "producto_no_existe" | "falta_serie" | "sobran_series"
  | "serie_repetida" | "serie_en_almacen" | "serie_otro_producto" | "serie_en_otro_documento";

export interface LineaRecepcionRevisada {
  sku: string; producto: string; cantidad: number; series: string[];
  productoId: string | null; requiereSerie: boolean;
  estado: EstadoLineaRecepcion; detalle: string | null; seriesMal: string[];
}

export interface RevisionRecepcion {
  almacenes: { id: string; nombre: string; codigo: string | null }[];
  socios: { id: string; nombre: string; ruc: string | null; categoria: string }[];
  sugerido: { almacenId: string | null; socioId: string | null; tipoOperacion: TipoOperacion };
  guiaRepetida: { id: string; referencia: string | null; estado: string } | null;
  fechaTraslado: string | null;
  lineas: LineaRecepcionRevisada[];
  lineasOk: number;
}

const normSku = (s: string) => (s ?? "").trim().toUpperCase();
const normSerie = (s: string) => (s ?? "").trim().toUpperCase();
const soloDigitos = (s: string) => (s ?? "").replace(/\D/g, "");
/** "T003- 123" → "T003-123" */
export const limpiarGuia = (g: string) => (g ?? "").replace(/\s+/g, "").toUpperCase().slice(0, 60);

/** dd/mm/aaaa o aaaa-mm-dd → aaaa-mm-dd (null si no se entiende) */
export function fechaIso(t: string): string | null {
  const s = (t ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const anio = m[3].length === 2 ? `20${m[3]}` : m[3];
  const mes = m[2].padStart(2, "0"), dia = m[1].padStart(2, "0");
  if (+mes < 1 || +mes > 12 || +dia < 1 || +dia > 31) return null;
  return `${anio}-${mes}-${dia}`;
}

/** Une las filas del mismo SKU (el Excel de stock trae una fila por serie). Puro: se prueba sin base. */
export function unirLineas(lineas: LineaArchivo[]): LineaArchivo[] {
  const out = new Map<string, LineaArchivo>();
  for (const l of lineas) {
    const sku = normSku(l.sku);
    const clave = sku || `#${normalizarNombre(l.producto)}`;
    const acc = out.get(clave) ?? { sku, producto: (l.producto ?? "").trim(), cantidad: 0, series: [], unidad: l.unidad };
    acc.cantidad += Number(l.cantidad) || 0;
    acc.series.push(...(l.series ?? []).map(normSerie).filter(Boolean));
    if (!acc.producto && l.producto) acc.producto = l.producto.trim();
    out.set(clave, acc);
  }
  return [...out.values()];
}

/** Almacenes que pueden recibir (no son el stock de un técnico). El almacenero, solo el suyo. */
async function almacenesDestino(u: UsuarioSesion) {
  const tecnicos = new Set((await db.persona.findMany({ where: { empresaId: u.empresaId, almacenId: { not: null } }, select: { almacenId: true } })).map((p) => p.almacenId!));
  const todos = await db.almacen.findMany({
    where: { empresaId: u.empresaId, activo: true, padreId: null },
    select: { id: true, nombre: true, codigo: true },
    orderBy: [{ codigo: "asc" }, { nombre: "asc" }],
  });
  return todos.filter((a) => !tecnicos.has(a.id) && (u.rol !== "ALMACENERO" || a.id === u.almacenId));
}

export async function revisarRecepcion(u: UsuarioSesion, archivo: RecepcionArchivo, opciones: OpcionesRecepcion = {}): Promise<RevisionRecepcion> {
  if (u.rol === "CONSULTA" || u.rol === "TECNICO") throw new ErrorNegocio("Tu rol no registra recepciones", 403);
  const empresaId = u.empresaId;

  // ── Destino y remitente sugeridos ──
  const almacenes = await almacenesDestino(u);
  const textoAlm = normalizarNombre(archivo.almacenTexto ?? "");
  const porTexto = textoAlm
    ? almacenes.find((a) => (a.codigo && normalizarNombre(a.codigo) === textoAlm) || normalizarNombre(a.nombre) === textoAlm)
      ?? almacenes.find((a) => (a.codigo && textoAlm.startsWith(normalizarNombre(a.codigo) + " ")) || normalizarNombre(a.nombre).includes(textoAlm) || textoAlm.includes(normalizarNombre(a.nombre)))
    : undefined;
  const almacenSugerido = porTexto?.id ?? (almacenes.length === 1 ? almacenes[0].id : null);

  const socios = await db.socio.findMany({
    where: { empresaId, activo: true, categoria: { in: ["CLIENTE", "PROVEEDOR"] } },
    select: { id: true, nombre: true, ruc: true, categoria: true },
    orderBy: { nombre: "asc" },
  });
  const ruc = soloDigitos(archivo.rucRemitente);
  const nombreRem = normalizarNombre(archivo.nombreRemitente ?? "");
  const socioSug = (ruc ? socios.find((s) => soloDigitos(s.ruc ?? "") === ruc) : undefined)
    ?? (nombreRem ? socios.find((s) => normalizarNombre(s.nombre) === nombreRem) : undefined)
    ?? (socios.filter((s) => s.categoria === "CLIENTE").length === 1 ? socios.find((s) => s.categoria === "CLIENTE") : undefined);
  const tipoSug: TipoOperacion = socioSug?.categoria === "PROVEEDOR" ? "COMPRA" : "CONSIGNACION_RECIBIDA";

  // ── Guía repetida ──
  const guia = limpiarGuia(archivo.guia);
  const repetida = guia
    ? await db.movimiento.findFirst({ where: { empresaId, tipo: "ENTRADA", documento: guia, estado: { not: "CANCELADO" } }, select: { id: true, referencia: true, estado: true } })
    : null;

  // ── Líneas ──
  const lineas = unirLineas(archivo.lineas ?? []);
  const skus = [...new Set(lineas.map((l) => l.sku).filter(Boolean))];
  const productos = await db.producto.findMany({ where: { empresaId, sku: { in: skus } }, select: { id: true, sku: true, nombre: true, requiereSerie: true, activo: true } });
  const prodPorSku = new Map(productos.map((p) => [normSku(p.sku), p]));

  const todasSeries = [...new Set(lineas.flatMap((l) => l.series))];
  const equipos = todasSeries.length
    ? await db.equipo.findMany({ where: { empresaId, serie: { in: todasSeries } }, select: { serie: true, almacenId: true, productoId: true, almacen: { select: { nombre: true } } } })
    : [];
  const eqPorSerie = new Map(equipos.map((e) => [normSerie(e.serie), e]));
  // Series ya puestas en otra recepción pendiente (borrador, en revisión o aprobada)
  const pendientes = todasSeries.length
    ? await db.movimientoItem.findMany({
        where: { series: { hasSome: todasSeries }, movimiento: { empresaId, tipo: "ENTRADA", estado: { in: ["BORRADOR", "EN_REVISION", "LISTO"] } } },
        select: { series: true, movimiento: { select: { referencia: true } } },
      })
    : [];
  const enDocumento = new Map<string, string>();
  for (const p of pendientes) for (const s of p.series) enDocumento.set(normSerie(s), p.movimiento.referencia ?? "otra recepción");

  const vistas = new Set<string>();
  const revisadas: LineaRecepcionRevisada[] = lineas.map((l) => {
    const base = { sku: l.sku, producto: l.producto, cantidad: l.cantidad, series: l.series, productoId: null as string | null, requiereSerie: false, seriesMal: [] as string[] };
    const mal = (estado: EstadoLineaRecepcion, detalle: string, seriesMal: string[] = []): LineaRecepcionRevisada => ({ ...base, estado, detalle, seriesMal });
    if (!l.sku) return mal("sin_sku", "La fila no tiene SKU");
    const p = prodPorSku.get(l.sku);
    if (!p || !p.activo) return mal("producto_no_existe", `El SKU ${l.sku} no está registrado: créalo primero en Maestros → Productos y vuelve a subir el archivo`);
    base.productoId = p.id;
    base.requiereSerie = p.requiereSerie;
    if (!base.producto) base.producto = p.nombre;
    if (!Number.isInteger(l.cantidad) || l.cantidad <= 0) {
      return mal("sin_cantidad", l.cantidad > 0 ? `La cantidad debe ser un número entero (vino ${l.cantidad})` : "Sin cantidad");
    }
    if (!p.requiereSerie) {
      // Producto sin serie: las series del archivo no se usan
      return { ...base, series: [], estado: "ok", detalle: l.series.length ? "Este producto no lleva serie: se ignoran las series del archivo" : null };
    }
    if (l.series.length < l.cantidad) return mal("falta_serie", `Lleva serie: vienen ${l.series.length} serie(s) para ${l.cantidad} unidad(es)`);
    if (l.series.length > l.cantidad) return mal("sobran_series", `Vienen ${l.series.length} serie(s) para ${l.cantidad} unidad(es)`);
    const repetidas: string[] = [], enAlmacen: string[] = [], otroProd: string[] = [], enDoc: string[] = [];
    for (const s of l.series) {
      if (vistas.has(s)) { repetidas.push(s); continue; }
      vistas.add(s);
      const eq = eqPorSerie.get(s);
      if (eq?.almacenId) enAlmacen.push(s);
      else if (eq?.productoId && eq.productoId !== p.id) otroProd.push(s);
      else if (enDocumento.has(s)) enDoc.push(s);
    }
    if (repetidas.length) return mal("serie_repetida", `Serie repetida en el archivo: ${repetidas.slice(0, 3).join(", ")}`, repetidas);
    if (enAlmacen.length) {
      const e = eqPorSerie.get(enAlmacen[0]);
      return mal("serie_en_almacen", `${enAlmacen.length} serie(s) ya están en un almacén (p. ej. ${enAlmacen[0]} en ${e?.almacen?.nombre ?? "otro almacén"})`, enAlmacen);
    }
    if (otroProd.length) return mal("serie_otro_producto", `${otroProd.length} serie(s) pertenecen a otro producto (p. ej. ${otroProd[0]})`, otroProd);
    if (enDoc.length) return mal("serie_en_otro_documento", `${enDoc.length} serie(s) ya están en la recepción ${enDocumento.get(enDoc[0])}, que aún no se valida`, enDoc);
    return { ...base, estado: "ok", detalle: null };
  });

  return {
    almacenes,
    socios,
    sugerido: { almacenId: opciones.almacenId ?? almacenSugerido, socioId: opciones.socioId ?? socioSug?.id ?? null, tipoOperacion: opciones.tipoOperacion ?? tipoSug },
    guiaRepetida: repetida,
    fechaTraslado: fechaIso(archivo.fechaTraslado),
    lineas: revisadas,
    lineasOk: revisadas.filter((l) => l.estado === "ok").length,
  };
}

/** Vuelve a revisar y crea UNA recepción en BORRADOR con las líneas OK. */
export async function crearRecepcionImportada(u: UsuarioSesion, archivo: RecepcionArchivo, opciones: OpcionesRecepcion) {
  if (!opciones.almacenId) throw new ErrorNegocio("Elige el almacén que recibe");
  const tipoOperacion = (opciones.tipoOperacion ?? "CONSIGNACION_RECIBIDA") as TipoOperacion;
  if (!OPERACIONES_RECEPCION.includes(tipoOperacion as (typeof OPERACIONES_RECEPCION)[number])) throw new ErrorNegocio("Tipo de operación no válido");
  exigirPermisoDocumento(u, "ENTRADA", { almacenDestinoId: opciones.almacenId });
  const rev = await revisarRecepcion(u, archivo, opciones);
  if (!rev.almacenes.some((a) => a.id === opciones.almacenId)) throw new ErrorNegocio("Ese almacén no puede recibir (no existe o es el stock de un técnico)");
  if (rev.guiaRepetida) throw new ErrorNegocio(`La guía ${limpiarGuia(archivo.guia)} ya está en la recepción ${rev.guiaRepetida.referencia ?? ""}`.trim());
  if (opciones.socioId && !rev.socios.some((s) => s.id === opciones.socioId)) throw new ErrorNegocio("El remitente elegido no existe o está inactivo");
  const ok = rev.lineas.filter((l) => l.estado === "ok" && l.productoId);
  if (!ok.length) throw new ErrorNegocio("No hay ninguna línea que se pueda recibir");

  const fecha = rev.fechaTraslado ? new Date(`${rev.fechaTraslado}T12:00:00-05:00`) : null;
  const doc = await crearDocumento({
    empresaId: u.empresaId,
    tipo: "ENTRADA",
    tipoOperacion,
    almacenDestinoId: opciones.almacenId,
    socioId: opciones.socioId || null,
    documento: limpiarGuia(archivo.guia) || undefined,
    fechaTraslado: fecha,
    observacion: `Importada desde ${archivo.origen === "pdf" ? "la guía en PDF" : "Excel"}${ok.length < rev.lineas.length ? ` (${rev.lineas.length - ok.length} línea(s) no se incluyeron)` : ""}`,
    usuario: u.nombre ?? u.usuario,
    items: ok.map((l) => ({ productoId: l.productoId!, cantidad: l.cantidad, series: l.requiereSerie ? l.series : [] })),
  });
  await registrar(u, "Importó recepción", "Recepción", { id: doc.id, ref: doc.referencia ?? undefined, detalle: `${ok.length} línea(s) desde ${archivo.origen === "pdf" ? "PDF" : "Excel"}${doc.documento ? ` · guía ${doc.documento}` : ""}` });
  return { id: doc.id, referencia: doc.referencia, lineas: ok.length, omitidas: rev.lineas.length - ok.length };
}
