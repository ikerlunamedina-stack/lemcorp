// Catálogo de productos (sistema nuevo): listado con stock total, edición e importación masiva por SKU.
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

export interface CamposProducto {
  nombre?: string;
  udm?: string | null;
  categoria?: string | null;
  precio?: number | null;
  requiereSerie?: boolean;
  /** Propio de la contrata o consignado por el operador */
  propiedad?: "PROPIO" | "CONSIGNADO";
  stockMin?: number | null;
  activo?: boolean;
}

const limpiar = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Productos de la empresa con su stock físico total (todas las ubicaciones) y en cuántos almacenes hay. */
export async function listarCatalogo(empresaId: string) {
  const [productos, stock] = await Promise.all([
    db.producto.findMany({ where: { empresaId }, orderBy: { nombre: "asc" } }),
    db.stock.groupBy({
      by: ["productoId", "almacenId"],
      where: { producto: { empresaId }, cantidad: { gt: 0 } },
      _sum: { cantidad: true },
    }),
  ]);
  const total = new Map<string, number>(), almacenes = new Map<string, number>();
  for (const s of stock) {
    total.set(s.productoId, (total.get(s.productoId) ?? 0) + (s._sum.cantidad ?? 0));
    almacenes.set(s.productoId, (almacenes.get(s.productoId) ?? 0) + 1);
  }
  return productos.map((p) => ({ ...p, stockTotal: total.get(p.id) ?? 0, almacenesConStock: almacenes.get(p.id) ?? 0 }));
}

function datos(c: CamposProducto) {
  const d: CamposProducto = {};
  if (c.nombre !== undefined) {
    const n = limpiar(c.nombre);
    if (!n) throw new ErrorNegocio("El nombre del producto es obligatorio");
    d.nombre = n;
  }
  if (c.udm !== undefined) d.udm = limpiar(c.udm) || null;
  if (c.categoria !== undefined) d.categoria = limpiar(c.categoria) || null;
  if (c.precio !== undefined) d.precio = c.precio;
  if (c.requiereSerie !== undefined) d.requiereSerie = c.requiereSerie;
  if (c.propiedad !== undefined) d.propiedad = c.propiedad;
  if (c.stockMin !== undefined) d.stockMin = c.stockMin;
  if (c.activo !== undefined) d.activo = c.activo;
  return d;
}

/** Edita un producto. El SKU no cambia (es la clave con la que se identifica en documentos e importaciones). */
export async function actualizarProducto(empresaId: string, id: string, c: CamposProducto) {
  const p = await db.producto.findFirst({ where: { id, empresaId }, select: { id: true, requiereSerie: true } });
  if (!p) throw new ErrorNegocio("Producto no encontrado", 404);
  // Quitar "requiere serie" con equipos registrados dejaría series huérfanas
  if (c.requiereSerie === false && p.requiereSerie) {
    const equipos = await db.equipo.count({ where: { productoId: id } });
    if (equipos > 0) throw new ErrorNegocio(`No se puede quitar "requiere serie": hay ${equipos} equipo(s) con serie de este producto`);
  }
  return db.producto.update({ where: { id }, data: datos(c) });
}

export interface FilaImportacion extends CamposProducto {
  sku: string;
  nombre: string;
}

/**
 * Importa productos por SKU: crea los nuevos y actualiza los existentes (solo los campos que trae la fila).
 * No borra nada. Devuelve cuántos se crearon / actualizaron y los errores por fila.
 */
export async function importarProductos(empresaId: string, filas: FilaImportacion[]) {
  const existentes = new Map(
    (await db.producto.findMany({ where: { empresaId }, select: { id: true, sku: true, requiereSerie: true } })).map((p) => [p.sku, p]),
  );
  let creados = 0, actualizados = 0;
  const errores: { fila: number; sku: string; error: string }[] = [];
  const vistos = new Set<string>();

  for (const [i, f] of filas.entries()) {
    const sku = limpiar(f.sku).toUpperCase();
    try {
      if (!sku) throw new ErrorNegocio("Falta el SKU");
      if (vistos.has(sku)) throw new ErrorNegocio("SKU repetido en el archivo");
      vistos.add(sku);
      const ex = existentes.get(sku);
      if (ex) {
        // Al actualizar no se quita "requiere serie" (podría haber equipos con serie)
        const c: CamposProducto = { ...f, requiereSerie: f.requiereSerie || ex.requiereSerie || undefined };
        await db.producto.update({ where: { id: ex.id }, data: datos(c) });
        actualizados++;
      } else {
        const d = datos(f);
        if (!d.nombre) throw new ErrorNegocio("Falta el nombre");
        const p = await db.producto.create({ data: { ...d, nombre: d.nombre, empresaId, sku } });
        existentes.set(sku, { id: p.id, sku, requiereSerie: p.requiereSerie });
        creados++;
      }
    } catch (e) {
      errores.push({ fila: i + 1, sku, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return { creados, actualizados, errores };
}
