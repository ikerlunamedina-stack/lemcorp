// Lógica de negocio de la Fase 1: Empresa → Obra → Almacén, stock por almacén.
// Todas las escrituras de stock pasan por `registrarMovimiento`, dentro de una
// transacción: el stock nunca queda negativo y las transferencias siempre
// restan en el origen y suman en el destino.
import { codigoError, registrarEvento } from "@/lib/server/eventos";
import { dniValido, limpiarDni } from "@/lib/dni";
import { Prisma, type TipoAlmacen, type TipoMovimiento, type TipoPersona } from "@prisma/client";
import { db } from "@/lib/db";
import { limpiarNombre, normalizarNombre } from "@/lib/normalizar";

export class ErrorNegocio extends Error {
  /** `registrado`: quien lo lanza ya lo anotó en el registro del sistema (respuestaError no lo repite) */
  constructor(message: string, public status = 400, public registrado = false) {
    super(message);
  }
}

function exigirNombre(nombre: string, campo: string) {
  const limpio = limpiarNombre(nombre);
  const norm = normalizarNombre(limpio);
  if (!norm) throw new ErrorNegocio(`El nombre de ${campo} no puede estar vacío`);
  return { nombre: limpio, nombreNorm: norm };
}

async function conDuplicado<T>(fn: () => Promise<T>, mensaje: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new ErrorNegocio(mensaje, 409);
    }
    throw e;
  }
}

// ─────────── Estructura ───────────

/** Estructura de UNA empresa (la del usuario de la sesión). */
export async function obtenerEstructura(empresaId: string) {
  return db.empresa.findMany({
    where: { id: empresaId },
    orderBy: { nombre: "asc" },
    include: {
      obras: {
        orderBy: { nombre: "asc" },
        include: {
          almacenes: {
            orderBy: [{ tipo: "asc" }, { nombre: "asc" }],
            include: {
              _count: { select: { equipos: true } },
              ubicaciones: { orderBy: [{ principal: "desc" }, { codigo: "asc" }] },
              persona: { select: { id: true, nombre: true } },
            },
          },
        },
      },
    },
  });
}

export async function crearEmpresa(input: { nombre: string; ruc?: string }) {
  const n = exigirNombre(input.nombre, "la empresa");
  const existente = await db.empresa.findUnique({ where: { nombreNorm: n.nombreNorm } });
  if (existente) throw new ErrorNegocio(`Ya existe la empresa "${existente.nombre}"`, 409);
  return conDuplicado(
    () => db.empresa.create({ data: { ...n, ruc: input.ruc?.trim() || null } }),
    `Ya existe la empresa "${n.nombre}"`,
  );
}

export async function crearObra(input: { empresaId: string; nombre: string; codigo?: string }) {
  const n = exigirNombre(input.nombre, "la obra");
  const empresa = await db.empresa.findUnique({ where: { id: input.empresaId } });
  if (!empresa || !empresa.activo) throw new ErrorNegocio("Empresa no encontrada", 404);
  const existente = await db.obra.findUnique({
    where: { empresaId_nombreNorm: { empresaId: empresa.id, nombreNorm: n.nombreNorm } },
  });
  if (existente) throw new ErrorNegocio(`Ya existe la obra "${existente.nombre}" en ${empresa.nombre}`, 409);
  return conDuplicado(
    () => db.obra.create({ data: { ...n, empresaId: empresa.id, codigo: input.codigo?.trim() || null } }),
    `Ya existe la obra "${n.nombre}"`,
  );
}

/** Códigos de almacén/ubicación: MAYÚSCULAS, letras y números, 2–12 caracteres. */
export function normalizarCodigo(codigo: string) {
  return normalizarNombre(codigo).replace(/\s+/g, "").slice(0, 12);
}

/** Primer código libre en la empresa a partir de una base (JIMENE, JIMENE2, JIMENE3…). */
async function codigoLibre(tx: Tx, empresaId: string, base: string) {
  const b = normalizarCodigo(base).slice(0, 10) || "ALM";
  const usados = new Set(
    (await tx.almacen.findMany({ where: { empresaId, codigo: { startsWith: b } }, select: { codigo: true } })).map((a) => a.codigo),
  );
  if (!usados.has(b)) return b;
  for (let i = 2; ; i++) if (!usados.has(`${b}${i}`)) return `${b}${i}`;
}

/** Ubicaciones estándar de todo almacén: STOCK (principal), AVERIADOS, BACKLOG (liquidable). */
const UBICACIONES_ESTANDAR = [
  { codigo: "STOCK", principal: true, liquidable: false },
  { codigo: "AVERIADOS", principal: false, liquidable: false },
  { codigo: "BACKLOG", principal: false, liquidable: true },
];

export async function crearAlmacen(input: {
  empresaId: string;
  obraId: string;
  nombre: string;
  tipo?: TipoAlmacen;
  codigo?: string;
  ruc?: string;
  razonSocial?: string;
  /** Almacén de zona del que depende */
  padreId?: string | null;
}) {
  const n = exigirNombre(input.nombre, "el almacén");
  const obra = await db.obra.findUnique({ where: { id: input.obraId } });
  if (!obra || !obra.activo || obra.empresaId !== input.empresaId) throw new ErrorNegocio("Obra no encontrada o inactiva", 404);
  const padre = input.padreId ? await exigirZona(input.empresaId, obra.id, input.padreId) : null;
  const existente = await db.almacen.findUnique({
    where: { obraId_nombreNorm: { obraId: obra.id, nombreNorm: n.nombreNorm } },
  });
  if (existente) throw new ErrorNegocio(`Ya existe el almacén "${existente.nombre}" en la obra ${obra.nombre}`, 409);
  const pedido = input.codigo ? normalizarCodigo(input.codigo) : "";
  if (input.codigo && pedido.length < 2) throw new ErrorNegocio("El código debe tener al menos 2 letras o números");
  return conDuplicado(
    () =>
      db.$transaction(async (tx) => {
        const codigo = pedido || (await codigoLibre(tx, input.empresaId, n.nombreNorm.replace(/\s+/g, "").slice(0, 6)));
        const almacen = await tx.almacen.create({
          data: {
            ...n,
            obraId: obra.id,
            empresaId: obra.empresaId,
            tipo: input.tipo ?? "SECUNDARIO",
            codigo,
            padreId: padre?.id ?? null,
            ruc: input.ruc?.trim() || null,
            razonSocial: input.razonSocial ? limpiarNombre(input.razonSocial) : null,
          },
        });
        await tx.ubicacion.createMany({
          data: UBICACIONES_ESTANDAR.map((u) => ({ ...u, empresaId: obra.empresaId, almacenId: almacen.id, ruta: `${codigo}/${u.codigo}` })),
        });
        return almacen;
      }),
    pedido ? `Ya existe un almacén con el código ${pedido}` : `Ya existe el almacén "${n.nombre}"`,
  );
}

/**
 * Almacén de zona válido: de la misma empresa y proyecto, activo, y que no dependa de otro
 * (un solo nivel: Zona -> almacenes de técnico/cuadrilla).
 */
async function exigirZona(empresaId: string, obraId: string, padreId: string) {
  const p = await db.almacen.findUnique({ where: { id: padreId }, include: { persona: { select: { id: true } } } });
  if (!p || p.empresaId !== empresaId) throw new ErrorNegocio("Almacén de zona no encontrado", 404);
  if (p.obraId !== obraId) throw new ErrorNegocio(`El almacén de zona «${p.nombre}» es de otro proyecto`);
  if (!p.activo) throw new ErrorNegocio(`El almacén de zona «${p.nombre}» está inactivo`);
  if (p.padreId || p.persona) throw new ErrorNegocio(`«${p.nombre}» no puede ser almacén de zona: depende de otro o es de un técnico`);
  return p;
}

/** Cambia (o quita, con null) el almacén de zona del que depende un almacén. */
export async function asignarZona(input: { empresaId: string; almacenId: string; padreId: string | null }) {
  const a = await exigirAlmacenDeEmpresa(input.almacenId, input.empresaId);
  if (input.padreId) {
    if (input.padreId === a.id) throw new ErrorNegocio("Un almacén no puede depender de sí mismo");
    if (await db.almacen.count({ where: { padreId: a.id } })) throw new ErrorNegocio(`«${a.nombre}» es un almacén de zona con almacenes a su cargo; no puede depender de otro`);
    await exigirZona(input.empresaId, a.obraId, input.padreId);
  }
  return db.almacen.update({ where: { id: a.id }, data: { padreId: input.padreId } });
}

/** Ubicación adicional dentro de un almacén (p. ej. ESTANTE-A, CUARENTENA). */
export async function crearUbicacion(input: { empresaId: string; almacenId: string; codigo: string; liquidable?: boolean }) {
  const almacen = await exigirAlmacenDeEmpresa(input.almacenId, input.empresaId);
  const codigo = normalizarCodigo(input.codigo);
  if (codigo.length < 2) throw new ErrorNegocio("El código de la ubicación debe tener al menos 2 letras o números");
  return conDuplicado(
    () =>
      db.ubicacion.create({
        data: { empresaId: input.empresaId, almacenId: almacen.id, codigo, ruta: `${almacen.codigo}/${codigo}`, liquidable: input.liquidable ?? false },
      }),
    `Ya existe la ubicación ${almacen.codigo}/${codigo}`,
  );
}

type Entidad = "empresa" | "obra" | "almacen" | "persona" | "ubicacion";

/**
 * Renombrar y/o activar/desactivar. Nunca se borra: el historial depende de estos registros.
 * Siempre limitado a la empresa del usuario (un registro de otra empresa da 404).
 */
/** Valida el DNI de un técnico y que no lo tenga otro técnico de la empresa. Devuelve el DNI limpio o null. */
async function exigirDniLibre(empresaId: string, documento: string | null | undefined, personaId?: string) {
  const dni = limpiarDni(documento);
  if (!dni) return null;
  if (!dniValido(dni)) throw new ErrorNegocio("El DNI debe tener 8 dígitos (o 9 a 12 caracteres si es carné de extranjería)");
  const otro = await db.persona.findFirst({ where: { empresaId, documento: dni, ...(personaId ? { id: { not: personaId } } : {}) }, select: { nombre: true } });
  if (otro) throw new ErrorNegocio(`El DNI ${dni} ya está registrado para ${otro.nombre}`, 409);
  return dni;
}

export async function actualizarEntidad(input: { empresaId: string; tipo: Entidad; id: string; nombre?: string; activo?: boolean; documento?: string | null }) {
  const data: { nombre?: string; nombreNorm?: string; activo?: boolean; documento?: string | null } = {};
  if (input.documento !== undefined) {
    if (input.tipo !== "persona") throw new ErrorNegocio("Solo un técnico tiene DNI");
    data.documento = await exigirDniLibre(input.empresaId, input.documento, input.id);
  }
  if (input.nombre !== undefined) Object.assign(data, exigirNombre(input.nombre, input.tipo));
  if (input.activo !== undefined) data.activo = input.activo;
  const msg = `Ya existe otro registro llamado "${data.nombre}"`;
  const { id, empresaId } = input;
  switch (input.tipo) {
    case "empresa":
      if (id !== empresaId) throw new ErrorNegocio("Registro no encontrado", 404);
      if (input.activo === false) throw new ErrorNegocio("No puedes desactivar tu propia empresa");
      return conDuplicado(() => db.empresa.update({ where: { id }, data }), msg);
    case "obra":
      return conDuplicado(() => db.obra.update({ where: { id, empresaId }, data }), msg);
    case "almacen":
      return conDuplicado(() => db.almacen.update({ where: { id, empresaId }, data }), msg);
    case "persona":
      return conDuplicado(() => db.persona.update({ where: { id, empresaId }, data }), msg);
    case "ubicacion": {
      // Las ubicaciones no se renombran (su ruta queda en el historial); solo se activan/desactivan
      const u = await db.ubicacion.findUnique({ where: { id } });
      if (!u || u.empresaId !== empresaId) throw new ErrorNegocio("Ubicación no encontrada", 404);
      if (u.principal && input.activo === false) throw new ErrorNegocio("La ubicación principal del almacén no se puede desactivar");
      return db.ubicacion.update({ where: { id }, data: { activo: input.activo ?? u.activo } });
    }
  }
}

/** Comprueba que un almacén pertenece a la empresa (404 si no). */
export async function exigirAlmacenDeEmpresa(almacenId: string, empresaId: string) {
  const a = await db.almacen.findUnique({ where: { id: almacenId } });
  if (!a || a.empresaId !== empresaId) throw new ErrorNegocio("Almacén no encontrado", 404);
  return a;
}

// ─────────── Personas (técnicos / contratistas) ───────────

export async function listarPersonas(empresaId: string) {
  return db.persona.findMany({
    where: { empresaId },
    orderBy: { nombre: "asc" },
    include: {
      _count: { select: { equipos: true, movimientos: true } },
      almacen: { select: { id: true, codigo: true, nombre: true, activo: true } },
    },
  });
}

/**
 * Crea el almacén móvil (tipo CONTRATISTA) de un técnico, con sus ubicaciones estándar,
 * y lo vincula a la persona. Nombre: "<OBRA> - <TÉCNICO>". Código: primer apellido (6 letras).
 */
export async function crearAlmacenTecnico(input: { empresaId: string; personaId: string; obraId: string; codigo?: string; padreId?: string | null }) {
  const persona = await db.persona.findUnique({ where: { id: input.personaId } });
  if (!persona || persona.empresaId !== input.empresaId) throw new ErrorNegocio("Técnico no encontrado", 404);
  if (persona.almacenId) throw new ErrorNegocio(`${persona.nombre} ya tiene almacén`, 409);
  const obra = await db.obra.findUnique({ where: { id: input.obraId } });
  if (!obra || obra.empresaId !== input.empresaId) throw new ErrorNegocio("Obra no encontrada", 404);
  const codigo = input.codigo || (await codigoLibre(db, input.empresaId, persona.nombreNorm.split(" ")[0].slice(0, 6)));
  const almacen = await crearAlmacen({
    empresaId: input.empresaId,
    obraId: obra.id,
    nombre: `${obra.nombre} - ${persona.nombre}`,
    tipo: "CONTRATISTA",
    codigo,
    ruc: persona.documento ?? undefined,
    razonSocial: persona.nombre,
    padreId: input.padreId,
  });
  await db.persona.update({ where: { id: persona.id }, data: { almacenId: almacen.id } });
  return almacen;
}

/** Crea el almacén móvil de todos los técnicos activos que aún no lo tienen. */
export async function crearAlmacenesTecnicos(input: { empresaId: string; obraId: string; padreId?: string | null }) {
  const pendientes = await db.persona.findMany({
    where: { empresaId: input.empresaId, activo: true, almacenId: null },
    orderBy: { nombre: "asc" },
  });
  const creados: string[] = [];
  const errores: string[] = [];
  for (const p of pendientes) {
    try {
      const a = await crearAlmacenTecnico({ empresaId: input.empresaId, personaId: p.id, obraId: input.obraId, padreId: input.padreId });
      creados.push(a.codigo ?? a.nombre);
    } catch (e) {
      errores.push(`${p.nombre}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { creados: creados.length, codigos: creados, errores };
}

export async function crearPersona(input: { empresaId: string; nombre: string; documento?: string; tipo?: TipoPersona }) {
  const n = exigirNombre(input.nombre, "la persona");
  const existente = await db.persona.findUnique({
    where: { empresaId_nombreNorm: { empresaId: input.empresaId, nombreNorm: n.nombreNorm } },
  });
  if (existente) throw new ErrorNegocio(`Ya existe "${existente.nombre}"`, 409);
  const documento = await exigirDniLibre(input.empresaId, input.documento);
  return conDuplicado(
    () =>
      db.persona.create({
        data: { ...n, empresaId: input.empresaId, documento, tipo: input.tipo ?? "TECNICO" },
      }),
    `Ya existe "${n.nombre}"`,
  );
}

// ─────────── Productos ───────────

export async function listarProductos(empresaId: string) {
  return db.producto.findMany({ where: { empresaId }, orderBy: { nombre: "asc" } });
}

export async function crearProducto(input: {
  empresaId: string;
  sku: string;
  nombre: string;
  udm?: string;
  categoria?: string;
  precio?: number;
  requiereSerie?: boolean;
  propiedad?: "PROPIO" | "CONSIGNADO";
  stockMin?: number;
}) {
  const sku = input.sku.trim().toUpperCase();
  if (!sku) throw new ErrorNegocio("El SKU es obligatorio");
  const nombre = limpiarNombre(input.nombre);
  if (!nombre) throw new ErrorNegocio("El nombre del producto es obligatorio");
  return conDuplicado(
    () =>
      db.producto.create({
        data: {
          empresaId: input.empresaId,
          sku,
          nombre,
          udm: input.udm?.trim() || null,
          categoria: input.categoria?.trim() || null,
          ...(input.propiedad ? { propiedad: input.propiedad } : {}),
          precio: input.precio ?? null,
          requiereSerie: input.requiereSerie ?? false,
          stockMin: input.stockMin ?? null,
        },
      }),
    `Ya existe un producto con SKU ${sku}`,
  );
}

// ─────────── Stock ───────────

/** Stock de un almacén: una fila por ubicación y producto (opcionalmente solo una ubicación). */
export async function stockPorAlmacen(almacenId: string, ubicacionId?: string) {
  const where = { almacenId, ...(ubicacionId ? { ubicacionId } : {}) };
  const [stock, equipos] = await Promise.all([
    db.stock.findMany({
      where,
      include: { producto: true, ubicacion: { select: { id: true, codigo: true, ruta: true } } },
      orderBy: [{ producto: { nombre: "asc" } }],
    }),
    db.equipo.groupBy({
      by: ["ubicacionId", "productoId"],
      where: { ...where, estado: { not: "DESPACHADO" } },
      _count: { _all: true },
    }),
  ]);
  const conSerie = new Map(equipos.map((e) => [`${e.ubicacionId}|${e.productoId}`, e._count._all]));
  return stock.map((s) => ({
    productoId: s.productoId,
    ubicacionId: s.ubicacionId,
    ubicacion: s.ubicacion.ruta,
    sku: s.producto.sku,
    nombre: s.producto.nombre,
    udm: s.producto.udm,
    categoria: s.producto.categoria,
    requiereSerie: s.producto.requiereSerie,
    propiedad: s.producto.propiedad,
    precio: s.producto.precio,
    cantidad: s.cantidad,
    equiposConSerie: conSerie.get(`${s.ubicacionId}|${s.productoId}`) ?? 0,
  }));
}

// ─────────── Movimientos ───────────

export interface ItemMovimientoInput {
  productoId: string;
  cantidad: number;
  series?: string[];
  /** Ubicación propia de la línea (si falta, la de la cabecera) */
  ubicacionOrigenId?: string;
  ubicacionDestinoId?: string;
  precioUnitario?: number;
}

export interface MovimientoInput {
  empresaId: string;
  tipo: TipoMovimiento;
  almacenOrigenId?: string;
  almacenDestinoId?: string;
  /** Ubicación de cabecera; si falta se usa la principal (STOCK) del almacén */
  ubicacionOrigenId?: string;
  ubicacionDestinoId?: string;
  personaId?: string;
  documento?: string;
  observacion?: string;
  usuario?: string;
  fecha?: Date;
  items: ItemMovimientoInput[];
}

// ─────────── Núcleo de movimientos (reutilizado por documentos) ───────────

export interface LineaAgrupada {
  productoId: string;
  cantidad: number;
  series: string[];
  ubicacionOrigenId?: string;
  ubicacionDestinoId?: string;
  precioUnitario?: number;
}
/** Líneas agrupadas por producto + ubicaciones (la misma combinación repetida se suma). */
export type ItemsAgrupados = Map<string, LineaAgrupada>;
type Tx = Prisma.TransactionClient;

export function agruparItems(items: ItemMovimientoInput[]): ItemsAgrupados {
  const out: ItemsAgrupados = new Map();
  for (const it of items) {
    if (!Number.isInteger(it.cantidad) || it.cantidad <= 0) throw new ErrorNegocio("Las cantidades deben ser enteros mayores que 0");
    const uo = it.ubicacionOrigenId || undefined;
    const ud = it.ubicacionDestinoId || undefined;
    const clave = `${it.productoId}|${uo ?? ""}|${ud ?? ""}`;
    const acc = out.get(clave) ?? { productoId: it.productoId, cantidad: 0, series: [], ubicacionOrigenId: uo, ubicacionDestinoId: ud, precioUnitario: it.precioUnitario };
    acc.cantidad += it.cantidad;
    acc.series.push(...(it.series ?? []).map((s) => s.trim().toUpperCase()).filter(Boolean));
    if (it.precioUnitario !== undefined) acc.precioUnitario = it.precioUnitario;
    out.set(clave, acc);
  }
  return out;
}

/** Validación estructural + agrupación de líneas. No toca la BD. */
export function normalizarMovimiento(
  input: Pick<MovimientoInput, "tipo" | "almacenOrigenId" | "almacenDestinoId" | "ubicacionOrigenId" | "ubicacionDestinoId" | "personaId" | "items">,
) {
  const { tipo } = input;
  const origenId = input.almacenOrigenId || undefined;
  const destinoId = input.almacenDestinoId || undefined;

  if (tipo === "ENTRADA" && (!destinoId || origenId)) throw new ErrorNegocio("Una entrada necesita solo almacén de destino");
  if (tipo === "SALIDA" && (!origenId || destinoId)) throw new ErrorNegocio("Una salida necesita solo almacén de origen");
  if (tipo === "TRANSFERENCIA" && (!origenId || !destinoId)) throw new ErrorNegocio("Una transferencia necesita origen y destino");
  // Origen = destino se permite si las ubicaciones son distintas (p. ej. HUB01/AVERIADOS → HUB01/STOCK);
  // eso se comprueba al resolver las ubicaciones.
  if (tipo === "AJUSTE" && Boolean(origenId) === Boolean(destinoId)) throw new ErrorNegocio("Un ajuste usa solo origen (restar) o solo destino (sumar)");
  if (!input.items?.length) throw new ErrorNegocio("El movimiento no tiene productos");

  return {
    tipo, origenId, destinoId,
    items: agruparItems(input.items),
    ubicacionOrigenId: input.ubicacionOrigenId || undefined,
    ubicacionDestinoId: input.ubicacionDestinoId || undefined,
  };
}

/** Ubicación pedida (debe ser de ese almacén y estar activa) o la principal del almacén. */
async function resolverUbicacion(tx: Tx, almacen: { id: string; nombre: string }, ubicacionId?: string) {
  const u = ubicacionId
    ? await tx.ubicacion.findUnique({ where: { id: ubicacionId } })
    : await tx.ubicacion.findFirst({ where: { almacenId: almacen.id, principal: true } });
  if (!u || u.almacenId !== almacen.id) throw new ErrorNegocio(ubicacionId ? `La ubicación no pertenece a ${almacen.nombre}` : `${almacen.nombre} no tiene ubicación principal`, 404);
  if (!u.activo) throw new ErrorNegocio(`La ubicación ${u.ruta} está inactiva`);
  return u;
}

/** Comprueba almacenes, ubicaciones (de cabecera y de línea), persona y productos. */
export async function resolverContexto(
  tx: Tx,
  empresaId: string,
  datos: {
    origenId?: string; destinoId?: string; ubicacionOrigenId?: string; ubicacionDestinoId?: string;
    personaId?: string; items: ItemsAgrupados;
  },
) {
  const ids = [datos.origenId, datos.destinoId].filter(Boolean) as string[];
  const almacenes = await tx.almacen.findMany({ where: { id: { in: ids } }, include: { obra: true } });
  const porId = new Map(almacenes.map((a) => [a.id, a]));
  for (const id of ids) {
    const a = porId.get(id);
    if (!a || a.empresaId !== empresaId) throw new ErrorNegocio("Almacén no encontrado", 404);
    if (!a.activo || !a.obra.activo) throw new ErrorNegocio(`El almacén "${a.nombre}" está inactivo`);
  }
  const origen = datos.origenId ? porId.get(datos.origenId)! : undefined;
  const destino = datos.destinoId ? porId.get(datos.destinoId)! : undefined;
  const ubicOrigen = origen ? await resolverUbicacion(tx, origen, datos.ubicacionOrigenId) : undefined;
  const ubicDestino = destino ? await resolverUbicacion(tx, destino, datos.ubicacionDestinoId) : undefined;
  if (ubicOrigen && ubicDestino && ubicOrigen.id === ubicDestino.id) {
    throw new ErrorNegocio("Origen y destino no pueden ser la misma ubicación");
  }

  // Ubicaciones de línea: deben pertenecer al almacén correspondiente
  const ubicPorId = new Map<string, NonNullable<typeof ubicOrigen>>();
  for (const u of [ubicOrigen, ubicDestino]) if (u) ubicPorId.set(u.id, u);
  for (const l of datos.items.values()) {
    if (l.ubicacionOrigenId) {
      if (!origen) throw new ErrorNegocio("Este movimiento no tiene almacén de origen");
      const u = ubicPorId.get(l.ubicacionOrigenId) ?? (await resolverUbicacion(tx, origen, l.ubicacionOrigenId));
      // Aunque ya esté en la caché (p. ej. es la de destino), debe ser del almacén de ORIGEN
      if (u.almacenId !== origen.id) throw new ErrorNegocio(`La ubicación ${u.ruta} no pertenece a ${origen.nombre}`);
      ubicPorId.set(u.id, u);
    }
    if (l.ubicacionDestinoId) {
      if (!destino) throw new ErrorNegocio("Este movimiento no tiene almacén de destino");
      const u = ubicPorId.get(l.ubicacionDestinoId) ?? (await resolverUbicacion(tx, destino, l.ubicacionDestinoId));
      if (u.almacenId !== destino.id) throw new ErrorNegocio(`La ubicación ${u.ruta} no pertenece a ${destino.nombre}`);
      ubicPorId.set(u.id, u);
    }
    const uo = l.ubicacionOrigenId ?? ubicOrigen?.id;
    const ud = l.ubicacionDestinoId ?? ubicDestino?.id;
    if (uo && ud && uo === ud) throw new ErrorNegocio("Origen y destino no pueden ser la misma ubicación");
  }

  let persona: { id: string; empresaId: string; activo: boolean } | null = null;
  if (datos.personaId) {
    persona = await tx.persona.findUnique({ where: { id: datos.personaId } });
    if (!persona || persona.empresaId !== empresaId || !persona.activo) throw new ErrorNegocio("Persona no encontrada o inactiva", 404);
  }

  const idsProd = [...new Set([...datos.items.values()].map((l) => l.productoId))];
  const productos = await tx.producto.findMany({ where: { id: { in: idsProd }, empresaId } });
  const productosPorId = new Map(productos.map((p) => [p.id, p]));
  for (const id of idsProd) if (!productosPorId.has(id)) throw new ErrorNegocio("Producto no encontrado", 404);
  return { origen, destino, ubicOrigen, ubicDestino, ubicPorId, persona, productosPorId };
}

type Contexto = Awaited<ReturnType<typeof resolverContexto>>;

/** Mueve stock y equipos línea a línea. Debe ejecutarse dentro de una transacción. */
export async function aplicarStock(tx: Tx, empresaId: string, ctx: Contexto, items: ItemsAgrupados) {
  const { origen, destino, persona, productosPorId, ubicPorId } = ctx;
  // Series repetidas en todo el documento (aunque estén en líneas distintas)
  const todas = [...items.values()].flatMap((l) => l.series);
  if (new Set(todas).size !== todas.length) throw new ErrorNegocio("Hay series repetidas en el documento");

  for (const it of items.values()) {
    const productoId = it.productoId;
    const prod = productosPorId.get(productoId)!;
    const ubicO = origen ? (it.ubicacionOrigenId ? ubicPorId.get(it.ubicacionOrigenId)! : ctx.ubicOrigen!) : undefined;
    const ubicD = destino ? (it.ubicacionDestinoId ? ubicPorId.get(it.ubicacionDestinoId)! : ctx.ubicDestino!) : undefined;

    if (prod.requiereSerie && it.series.length !== it.cantidad) {
      throw new ErrorNegocio(`${prod.nombre}: requiere ${it.cantidad} serie(s) y se recibieron ${it.series.length}`);
    }
    if (!prod.requiereSerie && it.series.length > 0 && it.series.length !== it.cantidad) {
      throw new ErrorNegocio(`${prod.nombre}: el número de series (${it.series.length}) no coincide con la cantidad (${it.cantidad})`);
    }

    // 1) Restar en la ubicación de origen (solo si hay stock suficiente — actualización condicional)
    if (origen && ubicO) {
      const r = await tx.stock.updateMany({
        where: { ubicacionId: ubicO.id, productoId, cantidad: { gte: it.cantidad } },
        data: { cantidad: { decrement: it.cantidad } },
      });
      if (r.count === 0) {
        const actual = await tx.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: ubicO.id, productoId } } });
        throw new ErrorNegocio(
          `Stock insuficiente de ${prod.nombre} en ${ubicO.ruta} (disponible: ${actual?.cantidad ?? 0}, solicitado: ${it.cantidad})`,
          409,
        );
      }
    }

    // 2) Sumar en la ubicación de destino
    if (destino && ubicD) {
      await tx.stock.upsert({
        where: { ubicacionId_productoId: { ubicacionId: ubicD.id, productoId } },
        create: { ubicacionId: ubicD.id, almacenId: destino.id, productoId, cantidad: it.cantidad },
        update: { cantidad: { increment: it.cantidad } },
      });
    }

    // 3) Mover equipos por serie
    if (it.series.length > 0) {
      const existentes = await tx.equipo.findMany({ where: { empresaId, serie: { in: it.series } } });
      const exPorSerie = new Map(existentes.map((e) => [e.serie, e]));

      if (origen && ubicO) {
        for (const serie of it.series) {
          const eq = exPorSerie.get(serie);
          if (!eq) throw new ErrorNegocio(`La serie ${serie} no existe en el sistema`);
          if (eq.almacenId !== origen.id || (eq.ubicacionId ?? ubicO.id) !== ubicO.id) {
            throw new ErrorNegocio(`La serie ${serie} no está en ${ubicO.ruta}`);
          }
          if (eq.productoId && eq.productoId !== productoId) throw new ErrorNegocio(`La serie ${serie} pertenece a otro producto`);
        }
        await tx.equipo.updateMany({
          where: { id: { in: it.series.map((s) => exPorSerie.get(s)!.id) } },
          data: destino && ubicD
            ? { almacenId: destino.id, ubicacionId: ubicD.id, personaId: null, estado: estadoPorUbicacion(ubicD) }
            : { almacenId: null, ubicacionId: null, personaId: persona?.id ?? null, estado: "DESPACHADO" },
        });
      } else if (destino && ubicD) {
        // Entrada / ajuste positivo: series nuevas, o que vuelven (estaban fuera de todo almacén)
        const nuevas: string[] = [];
        for (const serie of it.series) {
          const eq = exPorSerie.get(serie);
          if (!eq) nuevas.push(serie);
          else if (eq.almacenId) throw new ErrorNegocio(`La serie ${serie} ya está registrada en otro almacén`);
          else if (eq.productoId && eq.productoId !== productoId) throw new ErrorNegocio(`La serie ${serie} pertenece a otro producto`);
        }
        const devueltas = it.series.filter((s) => exPorSerie.has(s));
        if (devueltas.length) {
          await tx.equipo.updateMany({
            where: { empresaId, serie: { in: devueltas } },
            data: { almacenId: destino.id, ubicacionId: ubicD.id, personaId: null, estado: estadoPorUbicacion(ubicD) },
          });
        }
        if (nuevas.length) {
          await tx.equipo.createMany({
            data: nuevas.map((serie) => ({
              empresaId,
              productoId,
              serie,
              modelo: prod.nombre,
              almacenId: destino.id,
              ubicacionId: ubicD.id,
              estado: estadoPorUbicacion(ubicD),
              precio: it.precioUnitario ?? prod.precio,
            })),
          });
        }
      }
    }
  }
}

/**
 * Estado de un equipo según la ubicación a la que entra: RETIRO = retirado al cliente, por devolver;
 * AVERIADOS = averiado; cualquier otra (STOCK…) = disponible.
 */
export function estadoPorUbicacion(u: { codigo: string }): "DISPONIBLE" | "EN_RETIRO" | "AVERIADO" {
  return u.codigo === "RETIRO" ? "EN_RETIRO" : u.codigo === "AVERIADOS" ? "AVERIADO" : "DISPONIBLE";
}

/** Filas de MovimientoItem a partir de las líneas agrupadas. */
export function filasItems(items: ItemsAgrupados) {
  return [...items.values()].map((l) => ({
    productoId: l.productoId,
    cantidad: l.cantidad,
    series: l.series,
    ubicacionOrigenId: l.ubicacionOrigenId ?? null,
    ubicacionDestinoId: l.ubicacionDestinoId ?? null,
    precioUnitario: l.precioUnitario ?? null,
  }));
}

const CODIGO_REF: Record<TipoMovimiento, string> = { ENTRADA: "IN", SALIDA: "OUT", TRANSFERENCIA: "INT", AJUSTE: "ADJ" };

const FORMATO_REF = /^([A-Z0-9]+)\/(IN|OUT|INT|ADJ)\/\d+$/;

/**
 * Prefijo de numeración de la empresa (LEM en LEM/INT/00007). La referencia es única en TODA la base, así que dos
 * empresas no pueden compartir prefijo: cada una conserva el que ya usa en sus documentos, y una empresa que aún no
 * tiene documentos toma las 3 primeras letras de su nombre o, si ya son de otra empresa, 4 o 5 letras o las 3 con un
 * número (LEMA, RED2…). Si dos empresas nuevas eligen el mismo a la vez, el choque de la referencia única hace que
 * `conReintentoReferencia` repita y la segunda elija el siguiente libre.
 */
export async function prefijoEmpresa(tx: Tx, empresa: { id: string; nombreNorm: string }) {
  const letras = empresa.nombreNorm.replace(/[^A-Z0-9]/g, "") || "DOC";
  const base = letras.slice(0, 3);
  const candidatos = [...new Set([base, letras.slice(0, 4), letras.slice(0, 5)])];
  for (let i = 2; i <= 99; i++) candidatos.push(`${base}${i}`);
  // 1) El que la empresa ya usa (sus documentos numerados más recientes; todos los candidatos empiezan por la base)
  const propios = await tx.movimiento.findMany({
    where: { empresaId: empresa.id, referencia: { startsWith: base } },
    orderBy: { createdAt: "desc" }, take: 20, select: { referencia: true },
  });
  for (const m of propios) {
    const p = FORMATO_REF.exec(m.referencia ?? "")?.[1];
    if (p && candidatos.includes(p)) return p;
  }
  // 2) Empresa sin documentos todavía: el primer candidato que no use otra empresa
  for (const c of candidatos) {
    const ajeno = await tx.movimiento.findFirst({ where: { empresaId: { not: empresa.id }, referencia: { startsWith: `${c}/` } }, select: { id: true } });
    if (!ajeno) return c;
  }
  throw new ErrorNegocio("No se pudo asignar la numeración de documentos de la empresa");
}

/** Siguiente número de documento de la empresa para ese tipo, p. ej. LEM/INT/00007. */
export async function siguienteReferencia(tx: Tx, empresaId: string, tipo: TipoMovimiento) {
  const empresa = await tx.empresa.findUniqueOrThrow({ where: { id: empresaId }, select: { id: true, nombreNorm: true } });
  const prefijo = `${await prefijoEmpresa(tx, empresa)}/${CODIGO_REF[tipo]}/`;
  const ultimo = await tx.movimiento.findFirst({
    where: { empresaId, referencia: { startsWith: prefijo } },
    orderBy: { referencia: "desc" },
    select: { referencia: true },
  });
  const n = ultimo?.referencia ? Number(ultimo.referencia.slice(prefijo.length)) || 0 : 0;
  return `${prefijo}${String(n + 1).padStart(5, "0")}`;
}

/** Reintenta si dos documentos se numeran a la vez (choque de referencia única). */
export async function conReintentoReferencia<T>(fn: () => Promise<T>): Promise<T> {
  for (let intento = 0; ; intento++) {
    try {
      return await fn();
    } catch (e) {
      const choque = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
        && String((e.meta as { target?: unknown })?.target ?? "").includes("referencia");
      if (!choque || intento >= 4) throw e;
    }
  }
}

/**
 * Registra un movimiento YA VALIDADO (estado HECHO) y actualiza el stock por ubicación
 * en una sola transacción.
 *  - ENTRADA:       suma en destino.
 *  - SALIDA:        resta en origen (y, si hay persona, le entrega las series).
 *  - TRANSFERENCIA: resta en origen y suma en destino.
 *  - AJUSTE:        suma en destino ó resta en origen (uno de los dos).
 * Para documentos con estados (borrador → validado) ver documentos.ts.
 */
export async function registrarMovimiento(input: MovimientoInput) {
  const n = normalizarMovimiento(input);
  return conReintentoReferencia(() =>
    db.$transaction(
      async (tx) => {
        const ctx = await resolverContexto(tx, input.empresaId, { ...n, personaId: input.personaId });
        // Lo que sale no puede tocar el stock reservado por documentos en revisión o aprobados
        if (ctx.origen) {
          const { exigirDisponible } = await import("@/lib/server/reservas"); // import diferido: evita dependencia circular
          await exigirDisponible(tx, ctx.origen.id, [...n.items.values()].map((l) => ({
            ubicacionId: l.ubicacionOrigenId ?? ctx.ubicOrigen!.id, productoId: l.productoId, cantidad: l.cantidad, series: l.series,
          })));
        }
        await aplicarStock(tx, input.empresaId, ctx, n.items);
        const ahora = new Date();
        return tx.movimiento.create({
          data: {
            empresaId: input.empresaId,
            obraId: (ctx.origen ?? ctx.destino)!.obraId,
            tipo: n.tipo,
            referencia: await siguienteReferencia(tx, input.empresaId, n.tipo),
            estado: "HECHO",
            validadoEn: ahora,
            fecha: input.fecha ?? ahora,
            almacenOrigenId: ctx.origen?.id ?? null,
            almacenDestinoId: ctx.destino?.id ?? null,
            ubicacionOrigenId: ctx.ubicOrigen?.id ?? null,
            ubicacionDestinoId: ctx.ubicDestino?.id ?? null,
            personaId: ctx.persona?.id ?? null,
            documento: input.documento?.trim() || null,
            observacion: input.observacion?.trim() || null,
            usuario: input.usuario?.trim() || null,
            items: {
              create: filasItems(n.items),
            },
          },
          include: { items: true },
        });
      },
      { timeout: 30_000 },
    ),
  );
}


export async function listarMovimientos(filtro: { empresaId: string; almacenId?: string; limite?: number }) {
  const { empresaId, almacenId } = filtro;
  return db.movimiento.findMany({
    where: {
      empresaId,
      ...(almacenId ? { OR: [{ almacenOrigenId: almacenId }, { almacenDestinoId: almacenId }] } : {}),
    },
    orderBy: { fecha: "desc" },
    take: Math.min(filtro.limite ?? 50, 500),
    include: {
      almacenOrigen: { select: { nombre: true } },
      almacenDestino: { select: { nombre: true } },
      persona: { select: { nombre: true } },
      items: { include: { producto: { select: { sku: true, nombre: true } } } },
    },
  });
}

// ─────────── Respuesta de error común para las rutas API ───────────

export function respuestaError(e: unknown) {
  if (e instanceof ErrorNegocio) {
    // Al registro del sistema: accesos negados y demasiados intentos (lo demás son validaciones normales)
    if ((e.status === 403 || e.status === 429) && !e.registrado) {
      registrarEvento({ nivel: e.status === 429 ? "alerta" : "aviso", tipo: e.status === 429 ? "Demasiados intentos" : "Acceso negado", estado: e.status, detalle: e.message }, null, 60_000);
    }
    return Response.json({ ok: false, error: e.message }, { status: e.status });
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
    return Response.json({ ok: false, error: "Registro no encontrado" }, { status: 404 });
  }
  // Tabla que aún no existe (p. ej. la sección Personal antes de prepararla): mensaje claro en vez de "error interno"
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2021") {
    return Response.json({ ok: false, error: "Esta sección aún no está activada en Pirwa. El dueño de la plataforma debe pulsar \"Preparar sección Personal\" en Empresas clientes." }, { status: 503 });
  }
  // Error inesperado: queda en el registro con un código que la persona puede dictar a soporte
  const codigo = codigoError();
  const err = e instanceof Error ? e : new Error(String(e));
  registrarEvento({ nivel: "error", tipo: "Error del servidor", estado: 500, detalle: `${codigo} · ${err.message} · ${(err.stack ?? "").split("\n").slice(1, 4).map((l) => l.trim()).join(" | ")}` });
  return Response.json({ ok: false, error: `Error interno del servidor (código ${codigo})` }, { status: 500 });
}
