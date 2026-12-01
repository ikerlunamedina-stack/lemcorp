// Gestión de usuarios (solo administradores) y cambio de contraseña.
import { anotarFallo, superaLimite } from "@/lib/server/limite-intentos";
import { registrarEvento } from "@/lib/server/eventos";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { problemaPassword, type RolUsuario, type UsuarioSesion } from "@/lib/auth-shared";
import { hashPassword, hayUsuarios, invalidarCacheSesiones, normalizarUsuario, passwordTemporal, verificarPassword, crearSesion } from "@/lib/server/auth";
import { ErrorNegocio } from "@/lib/server/inventario";
import { limpiarNombre, normalizarNombre } from "@/lib/normalizar";
import { rolParaUsuario } from "@/lib/server/roles";

const FORMATO_USUARIO = /^[a-z0-9._-]{3,40}$/;

function validarUsuario(u: string) {
  const n = normalizarUsuario(u);
  if (!FORMATO_USUARIO.test(n)) {
    throw new ErrorNegocio("El usuario debe tener 3-40 caracteres: letras minúsculas, números, punto, guion o guion bajo (sin espacios)");
  }
  return n;
}

function validarPassword(pw: string, usuario?: string) {
  const p = problemaPassword(pw, usuario);
  if (p) throw new ErrorNegocio(`Contraseña no válida: ${p}`);
}

async function validarAlmacen(empresaId: string, rol: RolUsuario, almacenId: string | null | undefined) {
  if (rol !== "ALMACENERO" && rol !== "TECNICO") return null;
  if (!almacenId) throw new ErrorNegocio(rol === "TECNICO" ? "Un técnico necesita su almacén asignado" : "Un almacenero necesita un almacén asignado");
  const a = await db.almacen.findUnique({ where: { id: almacenId }, include: { persona: { select: { id: true } } } });
  if (!a || a.empresaId !== empresaId) throw new ErrorNegocio("Almacén no encontrado", 404);
  if (rol === "TECNICO" && !(a.persona || a.padreId || a.tipo === "CONTRATISTA")) {
    throw new ErrorNegocio("A un técnico se le asigna el almacén de su cuadrilla, no un almacén de zona");
  }
  return a.id;
}

const SELECCION = {
  id: true, nombre: true, usuario: true, email: true, rol: true, activo: true, almacenId: true,
  debeCambiarPassword: true, ultimoAcceso: true, bloqueadoHasta: true, createdAt: true, rolEmpresaId: true,
  almacen: { select: { nombre: true } }, rolEmpresa: { select: { nombre: true } },
} satisfies Prisma.UsuarioSelect;

export async function listarUsuarios(empresaId: string) {
  return db.usuario.findMany({ where: { empresaId }, orderBy: [{ activo: "desc" }, { nombre: "asc" }], select: SELECCION });
}

export async function crearUsuario(
  admin: UsuarioSesion,
  input: { nombre: string; usuario: string; rol: RolUsuario; almacenId?: string | null; email?: string; rolEmpresaId?: string | null },
) {
  const nombre = limpiarNombre(input.nombre);
  if (!nombre) throw new ErrorNegocio("El nombre es obligatorio");
  const usuario = validarUsuario(input.usuario);
  // Con rol a medida, lo que puede hacer sale de su rol base
  const aMedida = input.rolEmpresaId ? await rolParaUsuario(admin.empresaId, input.rolEmpresaId) : null;
  const rol = aMedida?.rol ?? input.rol;
  const almacenId = await validarAlmacen(admin.empresaId, rol, input.almacenId);
  const email = await emailLibre(admin.empresaId, input.email);
  const temporal = passwordTemporal();
  try {
    const creado = await db.usuario.create({
      data: {
        empresaId: admin.empresaId,
        nombre,
        usuario,
        email,
        rol,
        rolEmpresaId: aMedida?.rolEmpresaId ?? null,
        almacenId,
        passwordHash: await hashPassword(temporal),
        debeCambiarPassword: true,
      },
      select: SELECCION,
    });
    // La contraseña temporal solo se devuelve UNA vez, al administrador que lo crea.
    return { usuario: creado, passwordTemporal: temporal };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new ErrorNegocio(`El usuario "${usuario}" ya existe`, 409);
    }
    throw e;
  }
}

/** Correo opcional: válido y sin repetirse entre usuarios activos (con él también se entra). */
async function emailLibre(empresaId: string, email: string | null | undefined, menosId?: string) {
  const e = email?.trim().toLowerCase() || null;
  if (!e) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ErrorNegocio("Correo no válido");
  // Mismo aviso sea de tu empresa o de otra: no se revela si un correo existe en otra empresa
  const otro = await db.usuario.findFirst({ where: { email: { equals: e, mode: "insensitive" }, activo: true, ...(menosId ? { id: { not: menosId } } : {}) }, select: { id: true } });
  if (otro) throw new ErrorNegocio("Ese correo ya está en uso: elige otro", 409);
  void empresaId;
  return e;
}

async function adminsActivosRestantes(empresaId: string, excluirId: string) {
  return db.usuario.count({ where: { empresaId, rol: "ADMIN", activo: true, id: { not: excluirId } } });
}

export async function actualizarUsuario(
  admin: UsuarioSesion,
  input: { id: string; nombre?: string; rol?: RolUsuario; almacenId?: string | null; activo?: boolean; email?: string | null; rolEmpresaId?: string | null },
) {
  const u = await db.usuario.findUnique({ where: { id: input.id } });
  if (!u || u.empresaId !== admin.empresaId) throw new ErrorNegocio("Usuario no encontrado", 404);

  // Elegir un rol a medida fija el rol base; elegir un rol fijo quita el rol a medida
  const aMedida = input.rolEmpresaId ? await rolParaUsuario(admin.empresaId, input.rolEmpresaId) : null;
  const rol = aMedida?.rol ?? input.rol ?? (u.rol as RolUsuario);
  const quitaAdmin = u.rol === "ADMIN" && (rol !== "ADMIN" || input.activo === false);
  if (quitaAdmin && (await adminsActivosRestantes(admin.empresaId, u.id)) === 0) {
    throw new ErrorNegocio("Debe quedar al menos un administrador activo en la empresa");
  }
  if (u.id === admin.id && (input.activo === false || rol !== "ADMIN")) {
    throw new ErrorNegocio("No puedes desactivarte ni quitarte el rol de administrador a ti mismo");
  }

  const data: Prisma.UsuarioUncheckedUpdateInput = {};
  if (input.nombre !== undefined) {
    const nombre = limpiarNombre(input.nombre);
    if (!nombre) throw new ErrorNegocio("El nombre es obligatorio");
    data.nombre = nombre;
  }
  if (input.rolEmpresaId !== undefined || input.rol !== undefined) data.rolEmpresaId = aMedida?.rolEmpresaId ?? null;
  if (input.email !== undefined) data.email = await emailLibre(admin.empresaId, input.email, u.id);
  if (input.rol !== undefined || input.almacenId !== undefined || aMedida) {
    data.rol = rol;
    data.almacenId = await validarAlmacen(admin.empresaId, rol, input.almacenId !== undefined ? input.almacenId : u.almacenId);
  }
  if (input.activo !== undefined) data.activo = input.activo;

  const actualizado = await db.usuario.update({ where: { id: u.id }, data, select: SELECCION });
  if (input.activo === false) await db.sesion.deleteMany({ where: { usuarioId: u.id } });
  invalidarCacheSesiones(); // rol, almacén o estado cambian ya en la próxima petición
  return actualizado;
}

/** El administrador genera una contraseña temporal nueva y cierra todas las sesiones del usuario. */
export async function restablecerPassword(admin: UsuarioSesion, id: string) {
  const u = await db.usuario.findUnique({ where: { id } });
  if (!u || u.empresaId !== admin.empresaId) throw new ErrorNegocio("Usuario no encontrado", 404);
  const temporal = passwordTemporal();
  await db.$transaction([
    db.usuario.update({
      where: { id },
      data: { passwordHash: await hashPassword(temporal), debeCambiarPassword: true, intentosFallidos: 0, bloqueadoHasta: null },
    }),
    db.sesion.deleteMany({ where: { usuarioId: id } }),
  ]);
  invalidarCacheSesiones();
  return { passwordTemporal: temporal };
}

/** El propio usuario cambia su contraseña (obligatorio tras una temporal). */
export async function cambiarPassword(usuarioId: string, actual: string, nueva: string, req: Request) {
  const u = await db.usuario.findUnique({ where: { id: usuarioId } });
  if (!u) throw new ErrorNegocio("Usuario no encontrado", 404);
  // Quien tome un equipo con la sesión abierta no puede probar contraseñas sin fin
  if (superaLimite(`pw:${u.id}`, 5)) throw new ErrorNegocio("Demasiados intentos con la contraseña actual equivocada. Espera 15 minutos.", 429);
  if (!(await verificarPassword(actual, u.passwordHash))) {
    anotarFallo(`pw:${u.id}`);
    registrarEvento({ nivel: "aviso", tipo: "Contraseña actual equivocada al cambiarla", estado: 400 }, u);
    throw new ErrorNegocio("La contraseña actual no es correcta", 400);
  }
  validarPassword(nueva, u.usuario);
  if (actual === nueva) throw new ErrorNegocio("La nueva contraseña debe ser distinta de la actual");
  await db.$transaction([
    db.usuario.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(nueva), debeCambiarPassword: false } }),
    db.sesion.deleteMany({ where: { usuarioId: u.id } }), // cierra las demás sesiones
  ]);
  invalidarCacheSesiones();
  await crearSesion(u.id, req); // y abre una nueva en este dispositivo
  registrarEvento({ nivel: "info", tipo: "Cambió su contraseña", detalle: "Se cerraron sus demás sesiones" }, u);
}

/**
 * Configuración inicial: crea el primer administrador. Solo funciona mientras
 * no exista NINGÚN usuario en el sistema. Usa la empresa existente si el nombre coincide.
 */
export async function crearPrimerAdmin(
  input: { empresa: string; nombre: string; usuario: string; password: string },
  req: Request,
) {
  if (await hayUsuarios()) throw new ErrorNegocio("El sistema ya está configurado. Inicia sesión.", 409);
  const nombreEmpresa = limpiarNombre(input.empresa);
  const norm = normalizarNombre(nombreEmpresa);
  if (!norm) throw new ErrorNegocio("El nombre de la empresa es obligatorio");
  const nombre = limpiarNombre(input.nombre);
  if (!nombre) throw new ErrorNegocio("Tu nombre es obligatorio");
  const usuario = validarUsuario(input.usuario);
  validarPassword(input.password, input.usuario);

  const passwordHash = await hashPassword(input.password);
  const creado = await db.$transaction(async (tx) => {
    if ((await tx.usuario.count()) > 0) throw new ErrorNegocio("El sistema ya está configurado. Inicia sesión.", 409);
    const empresa = await tx.empresa.upsert({
      where: { nombreNorm: norm },
      create: { nombre: nombreEmpresa, nombreNorm: norm },
      update: {},
    });
    return tx.usuario.create({
      data: { empresaId: empresa.id, nombre, usuario, passwordHash, rol: "ADMIN", debeCambiarPassword: false, ultimoAcceso: new Date() },
    });
  });
  await crearSesion(creado.id, req);
}
