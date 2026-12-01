// Panel de Seguridad de la empresa (solo ADMIN): sesiones abiertas, intentos fallidos de entrada, cuentas bloqueadas,
// invitaciones pendientes y usuarios que no entran hace tiempo. Acciones: cerrar una sesión, cerrar todas las de un
// usuario y desbloquear una cuenta. Todo se limita a la empresa del administrador y queda en el historial.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { registrar } from "@/lib/server/auditoria";
import { alertasRecientes, registrarEvento } from "@/lib/server/eventos";
import { invalidarCacheSesiones } from "@/lib/server/auth";
import { correoConfigurado } from "@/lib/server/correo";
import { ErrorNegocio } from "@/lib/server/inventario";
import { dispositivo } from "@/lib/dispositivo";

const DIA = 86_400_000;

function exigirAdmin(u: UsuarioSesion) {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador ve el panel de seguridad", 403);
}

export { dispositivo };

export async function panelSeguridad(u: UsuarioSesion) {
  exigirAdmin(u);
  const ahora = new Date();
  const [usuarios, sesiones, eventos] = await Promise.all([
    db.usuario.findMany({
      where: { empresaId: u.empresaId },
      select: { id: true, nombre: true, usuario: true, rol: true, activo: true, ultimoAcceso: true, intentosFallidos: true, bloqueadoHasta: true, debeCambiarPassword: true, createdAt: true },
      orderBy: { nombre: "asc" },
    }),
    db.sesion.findMany({
      where: { usuario: { empresaId: u.empresaId }, expiresAt: { gt: ahora } },
      select: { id: true, usuarioId: true, ip: true, userAgent: true, createdAt: true, expiresAt: true, usuario: { select: { nombre: true, rol: true } } },
      orderBy: { createdAt: "desc" }, take: 300,
    }),
    db.auditoria.findMany({
      where: { empresaId: u.empresaId, entidad: "Sesión", createdAt: { gte: new Date(Date.now() - 30 * DIA) } },
      select: { id: true, createdAt: true, usuario: true, accion: true, detalle: true },
      orderBy: { createdAt: "desc" }, take: 500,
    }),
  ]);
  const activos = usuarios.filter((x) => x.activo);
  const bloqueados = activos.filter((x) => x.bloqueadoHasta && x.bloqueadoHasta > ahora);
  const pendientes = activos.filter((x) => x.debeCambiarPassword);
  const sinEntrar = activos.filter((x) => !x.debeCambiarPassword && (!x.ultimoAcceso || x.ultimoAcceso < new Date(Date.now() - 30 * DIA)));
  const fallidos = eventos.filter((e) => e.accion !== "Inició sesión");
  const entradas = eventos.filter((e) => e.accion === "Inició sesión");
  return {
    resumen: {
      sesiones: sesiones.length,
      bloqueados: bloqueados.length,
      fallidos30: fallidos.length,
      entradas7: entradas.filter((e) => e.createdAt > new Date(Date.now() - 7 * DIA)).length,
      pendientes: pendientes.length,
      sinEntrar: sinEntrar.length,
      alertas24: await alertasRecientes(u),
    },
    sesiones: sesiones.map((s) => ({ id: s.id, usuarioId: s.usuarioId, usuario: s.usuario.nombre, rol: s.usuario.rol, ip: s.ip, dispositivo: dispositivo(s.userAgent), desde: s.createdAt, vence: s.expiresAt, actual: s.usuarioId === u.id })),
    fallidos: fallidos.slice(0, 100),
    bloqueados: bloqueados.map((x) => ({ id: x.id, nombre: x.nombre, usuario: x.usuario, hasta: x.bloqueadoHasta })),
    pendientes: pendientes.map((x) => ({ id: x.id, nombre: x.nombre, usuario: x.usuario, desde: x.createdAt })),
    sinEntrar: sinEntrar.map((x) => ({ id: x.id, nombre: x.nombre, usuario: x.usuario, ultimoAcceso: x.ultimoAcceso })),
    configuracion: {
      dueñoConfigurado: !!process.env.PIRWA_PLATAFORMA?.trim(),
      correoConfigurado: correoConfigurado(),
      admins: activos.filter((x) => x.rol === "ADMIN").length,
    },
  };
}

async function usuarioDeEmpresa(u: UsuarioSesion, usuarioId: string) {
  const x = await db.usuario.findFirst({ where: { id: usuarioId, empresaId: u.empresaId }, select: { id: true, nombre: true } });
  if (!x) throw new ErrorNegocio("Usuario no encontrado", 404);
  return x;
}

export async function cerrarSesion(u: UsuarioSesion, sesionId: string) {
  exigirAdmin(u);
  const s = await db.sesion.findFirst({ where: { id: sesionId, usuario: { empresaId: u.empresaId } }, select: { id: true, usuario: { select: { id: true, nombre: true } } } });
  if (!s) throw new ErrorNegocio("Sesión no encontrada", 404);
  await db.sesion.delete({ where: { id: s.id } });
  invalidarCacheSesiones();
  await registrar(u, "Cerró una sesión", "Seguridad", { id: s.usuario.id, ref: s.usuario.nombre });
  registrarEvento({ nivel: "info", tipo: "Administrador cerró una sesión", detalle: `De ${s.usuario.nombre}` }, u);
}

export async function cerrarSesionesDe(u: UsuarioSesion, usuarioId: string) {
  exigirAdmin(u);
  const x = await usuarioDeEmpresa(u, usuarioId);
  const r = await db.sesion.deleteMany({ where: { usuarioId: x.id } });
  invalidarCacheSesiones();
  await registrar(u, "Cerró todas sus sesiones", "Seguridad", { id: x.id, ref: x.nombre, detalle: `${r.count} sesión(es)` });
  registrarEvento({ nivel: "info", tipo: "Administrador cerró sesiones", detalle: `${r.count} de ${x.nombre}` }, u);
  return r.count;
}

export async function desbloquear(u: UsuarioSesion, usuarioId: string) {
  exigirAdmin(u);
  const x = await usuarioDeEmpresa(u, usuarioId);
  await db.usuario.update({ where: { id: x.id }, data: { bloqueadoHasta: null, intentosFallidos: 0 } });
  await registrar(u, "Desbloqueó la cuenta", "Seguridad", { id: x.id, ref: x.nombre });
  registrarEvento({ nivel: "info", tipo: "Administrador desbloqueó una cuenta", detalle: x.nombre }, u);
}

/**
 * Emergencia (p. ej. sospecha de que alguien entró con una contraseña robada): cierra las sesiones de TODOS los
 * usuarios de la empresa menos las del propio administrador. Todos tendrán que volver a entrar.
 */
export async function cerrarSesionesEmpresa(u: UsuarioSesion) {
  exigirAdmin(u);
  const r = await db.sesion.deleteMany({ where: { usuario: { empresaId: u.empresaId }, usuarioId: { not: u.id } } });
  invalidarCacheSesiones();
  await registrar(u, "Cerró todas las sesiones de la empresa", "Seguridad", { detalle: `${r.count} sesión(es) · emergencia` });
  registrarEvento({ nivel: "alerta", tipo: "Cierre de emergencia de sesiones", detalle: `${r.count} sesión(es) cerradas por el administrador` }, u);
  return r.count;
}
