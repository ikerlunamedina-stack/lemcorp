// Roles a medida de cada empresa (solo el administrador): nombre, rol base (lo que puede HACER) y pantallas permitidas.
// Nunca dan más poder que su rol base; solo limitan lo que se ve (proxy + menú + documentos por tipo).
import type { RolUsuario, UsuarioSesion } from "@/lib/auth-shared";
import { BASES_ROL_A_MEDIDA, IDS_MODULOS } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { limpiarNombre, normalizarNombre } from "@/lib/normalizar";
import { invalidarCacheSesiones } from "@/lib/server/auth";
import { ErrorNegocio } from "@/lib/server/inventario";

export interface DatosRol { nombre: string; descripcion?: string | null; base: RolUsuario; modulos: string[] }

function exigirAdmin(u: UsuarioSesion) {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador gestiona los roles", 403);
}

function validar(d: DatosRol) {
  const nombre = limpiarNombre(d.nombre);
  if (!nombre) throw new ErrorNegocio("Ponle un nombre al rol");
  if (nombre.length > 60) throw new ErrorNegocio("El nombre del rol puede tener hasta 60 caracteres");
  if (!BASES_ROL_A_MEDIDA.includes(d.base)) throw new ErrorNegocio("El rol base debe ser Logística, Almacenero o Consulta");
  const modulos = [...new Set(d.modulos)].filter((m) => IDS_MODULOS.includes(m));
  if (!modulos.length) throw new ErrorNegocio("Elige al menos una pantalla");
  const descripcion = d.descripcion?.replace(/\s+/g, " ").trim().slice(0, 200) || null;
  return { nombre, nombreNorm: normalizarNombre(nombre), descripcion, base: d.base, modulos: IDS_MODULOS.filter((m) => modulos.includes(m)) };
}

async function rolDeEmpresa(u: UsuarioSesion, id: string) {
  const r = await db.rolEmpresa.findFirst({ where: { id, empresaId: u.empresaId } });
  if (!r) throw new ErrorNegocio("Rol no encontrado", 404);
  return r;
}

const nombreRepetido = async (empresaId: string, nombreNorm: string, menosId?: string) =>
  !!(await db.rolEmpresa.findFirst({ where: { empresaId, nombreNorm, ...(menosId ? { id: { not: menosId } } : {}) }, select: { id: true } }));

export async function listarRoles(u: UsuarioSesion) {
  exigirAdmin(u);
  const roles = await db.rolEmpresa.findMany({
    where: { empresaId: u.empresaId }, orderBy: { nombre: "asc" },
    select: { id: true, nombre: true, descripcion: true, base: true, modulos: true, _count: { select: { usuarios: { where: { activo: true } } } } },
  });
  return roles.map(({ _count, ...r }) => ({ ...r, usuarios: _count.usuarios }));
}

export async function crearRol(u: UsuarioSesion, d: DatosRol) {
  exigirAdmin(u);
  const datos = validar(d);
  if (await nombreRepetido(u.empresaId, datos.nombreNorm)) throw new ErrorNegocio(`Ya existe el rol "${datos.nombre}"`, 409);
  return db.rolEmpresa.create({ data: { empresaId: u.empresaId, ...datos } });
}

/** Al cambiar el rol base, sus usuarios cambian con él (y deben cumplir lo que pide: el almacenero, su almacén). */
export async function actualizarRol(u: UsuarioSesion, id: string, d: Partial<DatosRol>) {
  exigirAdmin(u);
  const actual = await rolDeEmpresa(u, id);
  const datos = validar({ nombre: actual.nombre, descripcion: actual.descripcion, base: actual.base as RolUsuario, modulos: actual.modulos, ...d });
  if (await nombreRepetido(u.empresaId, datos.nombreNorm, id)) throw new ErrorNegocio(`Ya existe el rol "${datos.nombre}"`, 409);
  if (datos.base === "ALMACENERO" && actual.base !== "ALMACENERO") {
    const sinAlmacen = await db.usuario.count({ where: { rolEmpresaId: id, activo: true, almacenId: null } });
    if (sinAlmacen) throw new ErrorNegocio(`${sinAlmacen} usuario(s) con este rol no tienen almacén asignado: un almacenero lo necesita`);
  }
  const r = await db.$transaction(async (tx) => {
    const r = await tx.rolEmpresa.update({ where: { id }, data: datos });
    if (datos.base !== actual.base) await tx.usuario.updateMany({ where: { rolEmpresaId: id }, data: { rol: datos.base } });
    return r;
  });
  invalidarCacheSesiones(); // las pantallas permitidas cambian ya en la próxima petición
  return r;
}

export async function eliminarRol(u: UsuarioSesion, id: string) {
  exigirAdmin(u);
  await rolDeEmpresa(u, id);
  const activos = await db.usuario.count({ where: { rolEmpresaId: id, activo: true } });
  if (activos) throw new ErrorNegocio(`Este rol lo tienen ${activos} usuario(s) activo(s): cámbiales el rol antes de borrarlo`);
  await db.rolEmpresa.delete({ where: { id } });
  invalidarCacheSesiones();
}

/** Para crear o cambiar un usuario: el rol a medida elegido (de la empresa) y su rol base. */
export async function rolParaUsuario(empresaId: string, rolEmpresaId: string) {
  const r = await db.rolEmpresa.findFirst({ where: { id: rolEmpresaId, empresaId }, select: { id: true, base: true } });
  if (!r) throw new ErrorNegocio("Rol no encontrado", 404);
  return { rolEmpresaId: r.id, rol: r.base as RolUsuario };
}
