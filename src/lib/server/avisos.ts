// Avisos de la campana: lo que le toca hacer a cada persona, calculado al momento (sin guardar nada).
//  TÉCNICO: material despachado por confirmar · SOT por llenar.
//  ALMACENERO: pedidos de técnicos por despachar · devoluciones por recibir · documentos de su almacén por enviar.
//  LOGÍSTICA / ADMIN: documentos por aprobar y por validar · SOT por liquidar · pedidos por despachar ·
//                     equipos retirados con más de 15 días sin devolver.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { MARCA_PEDIDO_TECNICO } from "@/lib/reabastecimiento-meta";
import { puestaAPunto } from "@/lib/server/puesta-a-punto";
import { contarPendientesPersonal } from "@/lib/server/tareas-justificaciones";
import { alertasRecientes } from "@/lib/server/eventos";

export interface Aviso { id: string; titulo: string; detalle: string; href: string; n: number; tono: "warn" | "info" | "danger" | "neutral" }

const MARCAS = [MARCA_PEDIDO_TECNICO, "PEDIDO DEL TÉCNICO"];
const plural = (n: number, s: string, p = `${s}s`) => `${n} ${n === 1 ? s : p}`;

/** Avisos de la sección Personal (todos los roles): mis tareas y, para logística, justificaciones por revisar y tareas vencidas. */
async function avisosPersonal(u: UsuarioSesion): Promise<Aviso[]> {
  const c = await contarPendientesPersonal(u);
  const out: Aviso[] = [];
  if (c.mias > 0) out.push({ id: "tareas", titulo: c.miasVencidas ? "Tareas vencidas" : "Mis tareas", detalle: c.miasVencidas ? `${plural(c.miasVencidas, "tarea")} pasó su plazo · ${plural(c.mias, "abierta")}` : plural(c.mias, "tarea abierta", "tareas abiertas"), href: "/tareas", n: c.mias, tono: c.miasVencidas ? "danger" : "info" });
  if (c.porRevisar > 0) out.push({ id: "justificaciones", titulo: "Justificaciones por revisar", detalle: plural(c.porRevisar, "justificación", "justificaciones"), href: "/personal/justificaciones", n: c.porRevisar, tono: "warn" });
  if (c.vencidasEquipo > 0) out.push({ id: "tareas-equipo", titulo: "Tareas del equipo vencidas", detalle: plural(c.vencidasEquipo, "tarea"), href: "/tareas?vista=equipo", n: c.vencidasEquipo, tono: "warn" });
  return out;
}

export async function avisosDe(u: UsuarioSesion): Promise<Aviso[]> {
  const [personal, operacion] = await Promise.all([avisosPersonal(u), avisosOperacion(u)]);
  return [...personal, ...operacion];
}

async function avisosOperacion(u: UsuarioSesion): Promise<Aviso[]> {
  const e = u.empresaId;
  const avisos: Aviso[] = [];
  const add = (a: Aviso) => { if (a.n > 0) avisos.push(a); };

  // Para todos: entradas a su cuenta desde un equipo nuevo en las últimas 48 h (si no fue él, que cambie la contraseña)
  const nuevos = await db.eventoSistema.findMany({
    where: { usuarioId: u.id, tipo: "Entrada desde un equipo nuevo", createdAt: { gte: new Date(Date.now() - 48 * 3_600_000) } },
    select: { detalle: true }, orderBy: { createdAt: "desc" }, take: 5,
  }).catch(() => []);
  add({ id: "equipo-nuevo", titulo: "Entrada desde un equipo nuevo", detalle: `${nuevos[0]?.detalle ?? ""}. Si no fuiste tú, cambia tu contraseña ya.`, href: "/cambiar-password", n: nuevos.length, tono: "warn" });

  if (u.rol === "TECNICO") {
    if (!u.almacenId) return [];
    const [porConfirmar, porLlenar] = await Promise.all([
      db.movimiento.count({ where: { empresaId: e, tipoOperacion: "CONSIGNACION_ENTREGADA", estado: "LISTO", almacenDestinoId: u.almacenId } }),
      db.ordenTrabajo.count({ where: { empresaId: e, almacenId: u.almacenId, estado: "PENDIENTE" } }),
    ]);
    add({ id: "confirmar", titulo: "Material por recibir", detalle: `${plural(porConfirmar, "entrega")}: confirma cuando lo tengas`, href: "/tecnico", n: porConfirmar, tono: "warn" });
    add({ id: "sot", titulo: "SOT por llenar", detalle: plural(porLlenar, "SOT", "SOT"), href: "/tecnico", n: porLlenar, tono: "info" });
    return avisos;
  }

  if (u.rol === "ALMACENERO") {
    if (!u.almacenId) return [];
    const [pedidos, devoluciones, borradores] = await Promise.all([
      db.movimiento.count({ where: { empresaId: e, estado: "EN_REVISION", almacenOrigenId: u.almacenId, numeroPedido: { in: MARCAS } } }),
      db.movimiento.count({ where: { empresaId: e, tipo: "TRANSFERENCIA", estado: { in: ["EN_REVISION", "LISTO"] }, almacenDestinoId: u.almacenId } }),
      db.movimiento.count({ where: { empresaId: e, estado: "BORRADOR", legacyId: null, OR: [{ almacenOrigenId: u.almacenId }, { tipo: "ENTRADA", almacenDestinoId: u.almacenId }] } }),
    ]);
    add({ id: "pedidos", titulo: "Pedidos de técnicos por despachar", detalle: plural(pedidos, "pedido"), href: "/transferencias", n: pedidos, tono: "warn" });
    add({ id: "devoluciones", titulo: "Devoluciones por recibir", detalle: plural(devoluciones, "transferencia"), href: "/transferencias", n: devoluciones, tono: "info" });
    add({ id: "borradores", titulo: "Documentos en borrador", detalle: `${plural(borradores, "documento")} sin enviar a revisión`, href: "/transferencias", n: borradores, tono: "neutral" });
    return avisos;
  }

  if (u.rol === "ADMIN" || u.rol === "SUPERVISOR") {
    const hace15 = new Date(Date.now() - 15 * 86_400_000);
    const [porAprobar, porValidar, sotLista, pedidos, retiradosViejos, bajasConHerramientas] = await Promise.all([
      db.movimiento.groupBy({ by: ["tipo"], where: { empresaId: e, estado: "EN_REVISION", legacyId: null }, _count: { _all: true } }),
      // Por validar: aprobados, menos las entregas a técnicos con usuario (esas las confirma el técnico)
      db.movimiento.findMany({
        where: { empresaId: e, estado: "LISTO", legacyId: null },
        select: { tipo: true, tipoOperacion: true, almacenDestino: { select: { usuarios: { where: { rol: "TECNICO", activo: true }, select: { id: true }, take: 1 } } } },
      }),
      db.ordenTrabajo.count({ where: { empresaId: e, estado: "LISTA" } }),
      db.movimiento.count({ where: { empresaId: e, estado: "EN_REVISION", numeroPedido: { in: MARCAS } } }),
      db.equipo.count({ where: { empresaId: e, estado: "EN_RETIRO", updatedAt: { lt: hace15 }, almacen: { padreId: { not: null } } } }),
      // Técnicos dados de baja (o almacén desactivado) que todavía tienen herramientas
      db.stock.groupBy({
        by: ["almacenId"],
        where: {
          cantidad: { gt: 0 },
          producto: { empresaId: e, categoria: { startsWith: "herramienta", mode: "insensitive" } },
          almacen: { OR: [{ activo: false }, { persona: { activo: false } }] },
        },
      }),
    ]);
    const clase = { ENTRADA: ["recepciones", "recepción", "recepciones"], TRANSFERENCIA: ["transferencias", "transferencia", "transferencias"], SALIDA: ["salidas", "salida", "salidas"] } as const;
    for (const g of porAprobar) {
      const c = clase[g.tipo as keyof typeof clase];
      if (!c) continue;
      add({ id: `aprobar-${g.tipo}`, titulo: `${c[2][0].toUpperCase()}${c[2].slice(1)} por aprobar`, detalle: plural(g._count._all, c[1], c[2]), href: `/${c[0]}`, n: g._count._all, tono: "warn" });
    }
    const validar = new Map<string, number>();
    for (const m of porValidar) {
      if (m.tipoOperacion === "CONSIGNACION_ENTREGADA" && m.almacenDestino?.usuarios.length) continue;
      validar.set(m.tipo, (validar.get(m.tipo) ?? 0) + 1);
    }
    for (const [tipo, n] of validar) {
      const c = clase[tipo as keyof typeof clase];
      if (!c) continue;
      add({ id: `validar-${tipo}`, titulo: `${c[2][0].toUpperCase()}${c[2].slice(1)} por validar`, detalle: `${plural(n, c[1], c[2])} aprobada${n === 1 ? "" : "s"}`, href: `/${c[0]}`, n, tono: "info" });
    }
    add({ id: "sot", titulo: "SOT por liquidar", detalle: `${plural(sotLista, "SOT", "SOT")} en aprobación`, href: "/liquidaciones", n: sotLista, tono: "warn" });
    add({ id: "pedidos", titulo: "Pedidos de técnicos sin despachar", detalle: plural(pedidos, "pedido"), href: "/transferencias", n: pedidos, tono: "neutral" });
    add({ id: "bajas", titulo: "Técnicos de baja con herramientas", detalle: `${plural(bajasConHerramientas.length, "técnico")} todavía con herramientas`, href: "/herramientas", n: bajasConHerramientas.length, tono: "danger" });
    if (u.rol === "ADMIN") {
      const faltan = (await puestaAPunto(u)).filter((p) => p.nivel === "falta" && p.n > 0).length;
      const alertas = await alertasRecientes(u);
      add({ id: "seguridad", titulo: "Alertas de seguridad", detalle: `${plural(alertas, "alerta o error", "alertas o errores")} en las últimas 24 h`, href: "/seguridad?vista=registro", n: alertas, tono: "danger" });
      add({ id: "puesta", titulo: "Puesta a punto", detalle: `${plural(faltan, "punto")} por configurar`, href: "/puesta-a-punto", n: faltan, tono: "neutral" });
    }
    add({ id: "retirados", titulo: "Equipos retirados sin devolver", detalle: `${plural(retiradosViejos, "equipo")} con más de 15 días en técnicos`, href: "/retirados", n: retiradosViejos, tono: "danger" });
  }
  return avisos;
}
