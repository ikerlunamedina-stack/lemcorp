// Socios de negocio: clientes, proveedores y transportistas (siempre elegidos de lista, nunca escritos a mano).
import { Prisma, type CategoriaSocio } from "@prisma/client";
import { db } from "@/lib/db";
import { limpiarNombre, normalizarNombre } from "@/lib/normalizar";
import { ErrorNegocio } from "@/lib/server/inventario";

export async function listarSocios(empresaId: string, categoria?: CategoriaSocio) {
  return db.socio.findMany({
    where: { empresaId, ...(categoria ? { categoria } : {}) },
    orderBy: [{ activo: "desc" }, { nombre: "asc" }],
    include: { _count: { select: { movimientos: true, transportes: true } } },
  });
}

interface DatosSocio { nombre?: string; ruc?: string; razonSocial?: string; categoria?: CategoriaSocio; email?: string; telefono?: string; activo?: boolean }

function limpiar(d: DatosSocio) {
  const out: Prisma.SocioUncheckedUpdateInput = {};
  if (d.nombre !== undefined) {
    const nombre = limpiarNombre(d.nombre);
    const nombreNorm = normalizarNombre(nombre);
    if (!nombreNorm) throw new ErrorNegocio("El nombre es obligatorio");
    out.nombre = nombre;
    out.nombreNorm = nombreNorm;
  }
  if (d.ruc !== undefined) {
    const ruc = d.ruc.replace(/\s+/g, "");
    if (ruc && !/^\d{8}$|^\d{11}$/.test(ruc)) throw new ErrorNegocio("El RUC debe tener 11 dígitos (o 8 si es DNI)");
    out.ruc = ruc || null;
  }
  if (d.razonSocial !== undefined) out.razonSocial = limpiarNombre(d.razonSocial) || null;
  if (d.categoria !== undefined) out.categoria = d.categoria;
  if (d.email !== undefined) out.email = d.email.trim() || null;
  if (d.telefono !== undefined) out.telefono = d.telefono.trim() || null;
  if (d.activo !== undefined) out.activo = d.activo;
  return out;
}

const duplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function crearSocio(empresaId: string, d: DatosSocio & { nombre: string }) {
  const data = limpiar(d);
  try {
    return await db.socio.create({ data: { ...(data as Prisma.SocioUncheckedCreateInput), empresaId } });
  } catch (e) {
    if (duplicado(e)) throw new ErrorNegocio(`Ya existe el socio "${limpiarNombre(d.nombre)}"`, 409);
    throw e;
  }
}

export async function actualizarSocio(empresaId: string, id: string, d: DatosSocio) {
  const s = await db.socio.findUnique({ where: { id } });
  if (!s || s.empresaId !== empresaId) throw new ErrorNegocio("Socio no encontrado", 404);
  try {
    return await db.socio.update({ where: { id }, data: limpiar(d) });
  } catch (e) {
    if (duplicado(e)) throw new ErrorNegocio("Ya existe otro socio con ese nombre", 409);
    throw e;
  }
}
