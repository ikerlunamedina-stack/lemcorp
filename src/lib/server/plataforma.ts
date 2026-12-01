// Dueño de la plataforma Pirwa: quien da de alta y suspende empresas clientes (contratas).
//   PIRWA_PLATAFORMA=usuario1,usuario2 (en .env / Vercel) → esos usuarios.
//   Si no está configurado → el PRIMER administrador activo de la empresa más antigua (el dueño), no todos sus administradores.
// Las empresas clientes nunca ven a las demás: todo lo demás sigue filtrado por empresaId.
import type { RolUsuario } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { nombresUnicos } from "@/lib/normalizar";
import { hashPassword, invalidarCacheSesiones, normalizarUsuario, passwordTemporal } from "@/lib/server/auth";
import { crearAlmacen, crearEmpresa, crearObra, ErrorNegocio } from "@/lib/server/inventario";

let empresaDuenaCache: { id: string | null; hasta: number } | null = null;
async function empresaDuena() {
  if (empresaDuenaCache && empresaDuenaCache.hasta > Date.now()) return empresaDuenaCache.id;
  const e = await db.empresa.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  empresaDuenaCache = { id: e?.id ?? null, hasta: Date.now() + 5 * 60_000 };
  return empresaDuenaCache.id;
}

/** ¿Es la empresa del dueño (la más antigua, LEMCORP)? Solo ella usa los datos del sistema anterior (blob compartido). */
let primerAdminCache: { usuario: string | null; hasta: number } | null = null;
/** Usuario del primer administrador activo de la empresa del dueño (cache de 5 minutos). */
async function primerAdminDuena() {
  if (primerAdminCache && primerAdminCache.hasta > Date.now()) return primerAdminCache.usuario;
  const e = await empresaDuena();
  const a = e ? await db.usuario.findFirst({ where: { empresaId: e, rol: "ADMIN", activo: true }, orderBy: { createdAt: "asc" }, select: { usuario: true } }) : null;
  primerAdminCache = { usuario: a?.usuario.toLowerCase() ?? null, hasta: Date.now() + 5 * 60_000 };
  return primerAdminCache.usuario;
}

export async function esEmpresaDuena(empresaId: string) {
  return empresaId === (await empresaDuena());
}

export async function esUsuarioPlataforma(u: { usuario: string; rol: RolUsuario | string; empresaId: string }) {
  const lista = (process.env.PIRWA_PLATAFORMA ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (lista.length) return lista.includes(u.usuario.toLowerCase());
  if (u.rol !== "ADMIN" || u.empresaId !== (await empresaDuena())) return false;
  return u.usuario.toLowerCase() === (await primerAdminDuena());
}

export async function exigirPlataforma(u: { usuario: string; rol: RolUsuario | string; empresaId: string }) {
  if (!(await esUsuarioPlataforma(u))) throw new ErrorNegocio("Solo el dueño de Pirwa gestiona las empresas clientes", 403);
}

/** Empresas clientes con lo esencial para saber si están usando Pirwa. */
export async function listarEmpresas() {
  const [empresas, usuarios, almacenes, tecnicos, productos, docs, sots, accesos] = await Promise.all([
    db.empresa.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, nombre: true, ruc: true, activo: true, createdAt: true } }),
    db.usuario.groupBy({ by: ["empresaId"], where: { activo: true }, _count: { _all: true } }),
    db.almacen.groupBy({ by: ["empresaId"], where: { activo: true }, _count: { _all: true } }),
    db.persona.groupBy({ by: ["empresaId"], where: { activo: true, tipo: "TECNICO" }, _count: { _all: true } }),
    db.producto.groupBy({ by: ["empresaId"], where: { activo: true }, _count: { _all: true } }),
    db.movimiento.groupBy({ by: ["empresaId"], where: { estado: "HECHO", legacyId: null, referencia: { not: null } }, _count: { _all: true } }),
    db.ordenTrabajo.groupBy({ by: ["empresaId"], where: { estado: "LIQUIDADA" }, _count: { _all: true } }),
    db.usuario.groupBy({ by: ["empresaId"], _max: { ultimoAcceso: true } }),
  ]);
  const m = <T extends { empresaId: string }>(l: T[], f: (x: T) => number | Date | null) => new Map(l.map((x) => [x.empresaId, f(x)]));
  const cu = m(usuarios, (x) => x._count._all), ca = m(almacenes, (x) => x._count._all), ct = m(tecnicos, (x) => x._count._all);
  const cp = m(productos, (x) => x._count._all), cd = m(docs, (x) => x._count._all), cs = m(sots, (x) => x._count._all);
  const ua = m(accesos, (x) => x._max.ultimoAcceso);
  const duena = await empresaDuena();
  return empresas.map((e) => ({
    ...e,
    duena: e.id === duena,
    usuarios: (cu.get(e.id) as number) ?? 0, almacenes: (ca.get(e.id) as number) ?? 0, tecnicos: (ct.get(e.id) as number) ?? 0,
    productos: (cp.get(e.id) as number) ?? 0, documentos: (cd.get(e.id) as number) ?? 0, sotLiquidadas: (cs.get(e.id) as number) ?? 0,
    ultimoAcceso: (ua.get(e.id) as Date | null)?.toISOString() ?? null,
  }));
}

const FORMATO_USUARIO = /^[a-z0-9._-]{3,40}$/;

export interface AltaEmpresa {
  empresa: { nombre: string; ruc?: string };
  proyecto: string;
  zonas: string[];
  admin: { nombre: string; usuario: string; email?: string };
}

/**
 * Alta completa de una contrata: empresa + primer proyecto + almacenes de zona + su primer administrador
 * (contraseña temporal que se devuelve UNA vez). Se valida todo antes de crear; si algo falla a mitad,
 * se borra lo recién creado para no dejar una empresa a medias.
 */
export async function crearEmpresaCompleta(d: AltaEmpresa) {
  const usuario = normalizarUsuario(d.admin.usuario);
  if (!FORMATO_USUARIO.test(usuario)) throw new ErrorNegocio("El usuario debe tener 3-40 caracteres: letras minúsculas, números, punto, guion o guion bajo");
  if (await db.usuario.findUnique({ where: { usuario } })) throw new ErrorNegocio(`El usuario "${usuario}" ya existe en Pirwa: elige otro`, 409);
  const nombreAdmin = d.admin.nombre.replace(/\s+/g, " ").trim();
  if (!nombreAdmin) throw new ErrorNegocio("Escribe el nombre del administrador");
  const zonas = nombresUnicos(d.zonas);
  if (!zonas.length) throw new ErrorNegocio("Indica al menos un almacén de zona (p. ej. «Almacén principal»)");
  if (zonas.length > 30) throw new ErrorNegocio("Máximo 30 almacenes de zona al crear la empresa");
  const ruc = d.empresa.ruc?.replace(/\D/g, "");
  if (ruc && ruc.length !== 11) throw new ErrorNegocio("El RUC debe tener 11 dígitos");

  const empresa = await crearEmpresa({ nombre: d.empresa.nombre, ruc: ruc || undefined });
  try {
    const obra = await crearObra({ empresaId: empresa.id, nombre: d.proyecto.trim() || "Proyecto principal" });
    const creadas: { id: string; nombre: string; codigo: string | null }[] = [];
    for (const z of zonas) creadas.push(await crearAlmacen({ empresaId: empresa.id, obraId: obra.id, nombre: z, tipo: "PRINCIPAL" }));
    const temporal = passwordTemporal();
    const admin = await db.usuario.create({
      data: {
        empresaId: empresa.id, nombre: nombreAdmin, usuario, email: d.admin.email?.trim() || null, rol: "ADMIN",
        passwordHash: await hashPassword(temporal), debeCambiarPassword: true,
      },
      select: { id: true, nombre: true, usuario: true },
    });
    return { empresa: { id: empresa.id, nombre: empresa.nombre }, proyecto: { id: obra.id, nombre: obra.nombre }, zonas: creadas.map((a) => ({ id: a.id, nombre: a.nombre, codigo: a.codigo })), admin, passwordTemporal: temporal };
  } catch (e) {
    await borrarEmpresaVacia(empresa.id);
    throw e;
  }
}

/** Solo para deshacer un alta a medias (empresa recién creada, sin movimientos). */
async function borrarEmpresaVacia(empresaId: string) {
  if (await db.movimiento.count({ where: { empresaId } })) return;
  await db.usuario.deleteMany({ where: { empresaId } });
  await db.ubicacion.deleteMany({ where: { empresaId } });
  await db.almacen.deleteMany({ where: { empresaId } });
  await db.obra.deleteMany({ where: { empresaId } });
  await db.empresa.delete({ where: { id: empresaId } }).catch(() => {});
}

/** Suspender o reactivar una empresa cliente (sus usuarios dejan de poder entrar). La del dueño no se suspende. */
export async function cambiarEstadoEmpresa(id: string, activo: boolean) {
  const e = await db.empresa.findUnique({ where: { id }, select: { id: true, nombre: true } });
  if (!e) throw new ErrorNegocio("Empresa no encontrada", 404);
  if (!activo && id === (await empresaDuena())) throw new ErrorNegocio("No puedes suspender la empresa del dueño de Pirwa");
  await db.empresa.update({ where: { id }, data: { activo } });
  if (!activo) {
    await db.sesion.deleteMany({ where: { usuario: { empresaId: id } } });
    invalidarCacheSesiones();
  }
  return { id: e.id, nombre: e.nombre, activo };
}

/**
 * Nuevo acceso para el administrador de una empresa cliente (perdió la contraseña temporal o no le llegó el mensaje):
 * otra contraseña temporal (se devuelve UNA vez), debe cambiarla al entrar y se cierran sus sesiones.
 * No sirve para la empresa del dueño (su contraseña se cambia en Mi perfil).
 */
export async function nuevoAccesoAdmin(empresaId: string) {
  const e = await db.empresa.findUnique({ where: { id: empresaId }, select: { id: true, nombre: true } });
  if (!e) throw new ErrorNegocio("Empresa no encontrada", 404);
  if (empresaId === (await empresaDuena())) throw new ErrorNegocio("Tu propia contraseña se cambia en Mi perfil");
  const admin = await db.usuario.findFirst({
    where: { empresaId, rol: "ADMIN", activo: true }, orderBy: { createdAt: "asc" }, select: { id: true, nombre: true, usuario: true },
  });
  if (!admin) throw new ErrorNegocio("La empresa no tiene un administrador activo", 404);
  const temporal = passwordTemporal();
  await db.$transaction([
    db.usuario.update({ where: { id: admin.id }, data: { passwordHash: await hashPassword(temporal), debeCambiarPassword: true, intentosFallidos: 0, bloqueadoHasta: null } }),
    db.sesion.deleteMany({ where: { usuarioId: admin.id } }),
  ]);
  invalidarCacheSesiones();
  return { empresa: { id: e.id, nombre: e.nombre }, admin: { nombre: admin.nombre, usuario: admin.usuario }, passwordTemporal: temporal };
}
