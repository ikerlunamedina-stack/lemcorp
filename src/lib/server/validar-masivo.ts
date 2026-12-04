// Validar varios documentos a la vez (de la lista de Recepciones / Transferencias / Salidas).
// Cada documento seleccionado pasa por los pasos que le falten (enviar a revisión → aprobar → validar) con las MISMAS reglas
// de siempre. Antes de tocar nada se hace una PRUEBA de todos juntos dentro de una transacción que se deshace al final
// (cada uno con su punto de guardado): así se detecta el stock que no alcanza (también entre los seleccionados), series que no
// están en su sitio, etc. Los que fallan la prueba NO se tocan; solo se validan los que pasaron.
// Guía de remisión (pedido del dueño): en lo masivo, a la recepción o transferencia que no la tenga se le pone una AUTOMÁTICA
// (GR-000001, GR-000002… correlativo por empresa) justo antes de validarla; queda en el Historial.
import type { TipoMovimiento } from "@prisma/client";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ACCION_DOC, ENTIDAD_DOC, registrar } from "@/lib/server/auditoria";
import { accionDocumento, actualizarGuia, tecnicoQueConfirma, type AccionDocumento } from "@/lib/server/documentos";
import { aplicarStock, ErrorNegocio, normalizarMovimiento, resolverContexto } from "@/lib/server/inventario";
import { exigirDisponible } from "@/lib/server/reservas";
import { avisoDespacho } from "@/lib/server/personal-equipo";
import { exigirPermisoDocumento } from "@/app/api/v1/documentos/esquema";
import { esPedidoTecnico } from "@/lib/reabastecimiento-meta";

export const MAX_MASIVO = 50;

export interface RevisionMasiva { id: string; referencia: string | null; estado: string; ok: boolean; motivo: string | null; pasos: AccionDocumento[]; guiaAuto: boolean }

export const PREFIJO_GUIA_AUTO = "GR-";

/** Siguientes guías automáticas de la empresa (GR-000001…), a partir de la mayor ya usada. */
async function guiasAutomaticas(empresaId: string, cuantas: number) {
  const usadas = await db.movimiento.findMany({ where: { empresaId, documento: { startsWith: PREFIJO_GUIA_AUTO } }, select: { documento: true } });
  let n = usadas.reduce((max, m) => Math.max(max, Number(/^GR-(\d+)$/.exec(m.documento ?? "")?.[1] ?? 0)), 0);
  return Array.from({ length: cuantas }, () => `${PREFIJO_GUIA_AUTO}${String(++n).padStart(6, "0")}`);
}

const PASOS: Record<string, AccionDocumento[]> = { BORRADOR: ["revision", "aprobar", "validar"], EN_REVISION: ["aprobar", "validar"], LISTO: ["validar"] };
const textoError = (e: unknown) => (e instanceof Error ? e.message : String(e));

class Deshacer extends Error {}

/** Revisa (sin cambiar nada) si cada documento se puede llevar a Hecho, en el orden dado. */
export async function revisarMasivo(u: UsuarioSesion, tipo: TipoMovimiento, ids: string[]): Promise<RevisionMasiva[]> {
  if (!ids.length) throw new ErrorNegocio("Selecciona al menos un documento");
  if (ids.length > MAX_MASIVO) throw new ErrorNegocio(`Puedes validar hasta ${MAX_MASIVO} documentos a la vez`);
  const docs = await db.movimiento.findMany({
    where: { id: { in: ids }, empresaId: u.empresaId, tipo, legacyId: null },
    include: { items: { include: { producto: { select: { nombre: true, requiereSerie: true } } } } },
  });
  const porId = new Map(docs.map((d) => [d.id, d]));
  const salida: RevisionMasiva[] = [];
  const aProbar: { r: RevisionMasiva; d: (typeof docs)[number] }[] = [];

  // 1) Reglas que no necesitan mover nada
  for (const id of ids) {
    const d = porId.get(id);
    const r: RevisionMasiva = { id, referencia: d?.referencia ?? null, estado: d?.estado ?? "", ok: false, motivo: null, pasos: PASOS[d?.estado ?? ""] ?? [], guiaAuto: false };
    salida.push(r);
    if (!d) { r.motivo = "Documento no encontrado"; continue; }
    if (d.estado === "HECHO") { r.motivo = "Ya está validado"; continue; }
    if (d.estado === "CANCELADO") { r.motivo = "Está cancelado"; continue; }
    if (d.tipoOperacion === "LIQUIDACION_OT") { r.motivo = "Lo generó una liquidación de SOT: se corrige desde la SOT"; continue; }
    try {
      exigirPermisoDocumento(u, tipo, d);
      if (r.pasos.includes("aprobar") && u.rol !== "ADMIN" && u.rol !== "SUPERVISOR" && !(u.rol === "ALMACENERO" && esPedidoTecnico(d))) {
        throw new ErrorNegocio("Falta aprobarlo y solo un supervisor o administrador puede aprobar");
      }
      const tec = await tecnicoQueConfirma(d);
      if (tec) throw new ErrorNegocio(`Lo confirma ${tec.nombre} desde su celular cuando recibe el material`);
      if (!d.items.length) throw new ErrorNegocio("No tiene productos");
      r.guiaAuto = (tipo === "ENTRADA" || tipo === "TRANSFERENCIA") && !d.documento?.trim();
      const sinSerie = d.items.find((i) => i.producto.requiereSerie && i.series.length !== i.cantidad);
      if (sinSerie) throw new ErrorNegocio(`${sinSerie.producto.nombre}: lleva ${sinSerie.series.length} de ${sinSerie.cantidad} serie(s)`);
      aProbar.push({ r, d });
    } catch (e) {
      r.motivo = textoError(e);
    }
  }

  // 2) Prueba de stock y series de todos juntos, en orden, dentro de una transacción que se deshace
  if (aProbar.length) {
    await db.$transaction(async (tx) => {
      for (const { r, d } of aProbar) {
        await tx.$executeRawUnsafe("SAVEPOINT prueba_doc");
        try {
          const lineas = d.items.map((i) => ({
            productoId: i.productoId, cantidad: i.cantidad, series: i.series,
            ubicacionOrigenId: i.ubicacionOrigenId ?? undefined, ubicacionDestinoId: i.ubicacionDestinoId ?? undefined,
            precioUnitario: i.precioUnitario ?? undefined,
          }));
          if (d.almacenOrigenId) {
            await exigirDisponible(tx, d.almacenOrigenId, d.items.map((i) => ({
              ubicacionId: i.ubicacionOrigenId ?? d.ubicacionOrigenId ?? "", productoId: i.productoId, cantidad: i.cantidad, series: i.series,
            })), d.id);
          }
          await tx.movimiento.update({ where: { id: d.id }, data: { estado: "HECHO" } }); // deja de reservar, como al validar
          const n = normalizarMovimiento({
            tipo: d.tipo, almacenOrigenId: d.almacenOrigenId ?? undefined, almacenDestinoId: d.almacenDestinoId ?? undefined,
            ubicacionOrigenId: d.ubicacionOrigenId ?? undefined, ubicacionDestinoId: d.ubicacionDestinoId ?? undefined, items: lineas,
          });
          const ctx = await resolverContexto(tx, u.empresaId, n);
          await aplicarStock(tx, u.empresaId, ctx, n.items);
          await tx.$executeRawUnsafe("RELEASE SAVEPOINT prueba_doc");
          r.ok = true;
        } catch (e) {
          await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT prueba_doc");
          r.motivo = textoError(e);
        }
      }
      throw new Deshacer(); // nada de la prueba se guarda
    }, { timeout: 60_000 }).catch((e) => { if (!(e instanceof Deshacer)) throw e; });
  }
  return salida;
}

/** Vuelve a revisar y lleva a Hecho solo los que pasan la prueba, uno por uno con las reglas de siempre. */
export async function validarMasivo(u: UsuarioSesion, tipo: TipoMovimiento, ids: string[]) {
  const revision = await revisarMasivo(u, tipo, ids);
  const validados: string[] = [];
  const fallidos: { id: string; referencia: string | null; motivo: string }[] = revision.filter((r) => !r.ok).map((r) => ({ id: r.id, referencia: r.referencia, motivo: r.motivo ?? "No se puede validar" }));
  let fueraDeHorario: string | null = null;
  const buenos = revision.filter((x) => x.ok);
  const guias = await guiasAutomaticas(u.empresaId, buenos.filter((r) => r.guiaAuto).length);
  for (const r of buenos) {
    let paso: AccionDocumento | null = null;
    try {
      if (r.guiaAuto) {
        const guia = guias.shift()!;
        await actualizarGuia(r.id, u.empresaId, guia, tipo);
        await registrar(u, "Completó la guía", ENTIDAD_DOC[tipo], { id: r.id, ref: r.referencia, detalle: `Guía automática ${guia} (validación masiva)` });
      }
      for (paso of r.pasos) {
        await accionDocumento(r.id, u.empresaId, paso, tipo);
        await registrar(u, ACCION_DOC[paso] ?? paso, ENTIDAD_DOC[tipo], { id: r.id, ref: r.referencia, detalle: paso === "validar" ? "Validación masiva" : null });
      }
      validados.push(r.id);
    } catch (e) {
      fallidos.push({ id: r.id, referencia: r.referencia, motivo: `${textoError(e)}${paso && paso !== "revision" ? ` (quedó antes del paso «${ACCION_DOC[paso] ?? paso}»)` : ""}` });
    }
  }
  if (validados.length && (tipo === "TRANSFERENCIA" || tipo === "SALIDA")) {
    fueraDeHorario = await avisoDespacho(u);
    if (fueraDeHorario) await registrar(u, "Validación masiva", ENTIDAD_DOC[tipo], { detalle: `Fuera del horario de despacho (${validados.length} documento(s))` });
  }
  return { validados, fallidos, aviso: fueraDeHorario };
}
