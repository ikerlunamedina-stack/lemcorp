// Validación compartida de documentos de operaciones y reglas por rol.
import { z } from "zod";
import type { TipoMovimiento } from "@prisma/client";
import { MODULO_DE_DOCUMENTO, MODULOS, type UsuarioSesion } from "@/lib/auth-shared";
import { ErrorNegocio } from "@/lib/server/inventario";

export const CLASES = { recepciones: "ENTRADA", transferencias: "TRANSFERENCIA", salidas: "SALIDA", ajustes: "AJUSTE" } as const satisfies Record<string, TipoMovimiento>;
export type Clase = keyof typeof CLASES;

export function tipoDeClase(clase: string | null): TipoMovimiento {
  if (!clase || !(clase in CLASES)) throw new ErrorNegocio("Clase de documento no válida (recepciones, transferencias, salidas o ajustes)");
  return CLASES[clase as Clase];
}

const opt = z.string().max(80).optional().nullable();

export const documentoSchema = z.object({
  tipoOperacion: z.enum([
    "CONSIGNACION_ENTREGADA", "DEVOLUCION_CONTRATA", "ENTRE_ALMACENES", "ENTRE_CONTRATAS",
    "CONSIGNACION_RECIBIDA", "COMPRA", "REGULARIZACION", "DEVOLUCION_CLIENTE", "BAJA", "AJUSTE_INVENTARIO",
  ]),
  almacenOrigenId: opt,
  almacenDestinoId: opt,
  ubicacionOrigenId: opt,
  ubicacionDestinoId: opt,
  socioId: opt,
  numeroPedido: z.string().max(60).optional(),
  motivoAjuste: z.enum(["DIFERENCIA_INVENTARIO", "MERMA", "DANIO", "OTRO"]).optional().nullable(),
  transportistaId: opt,
  placa: z.string().max(20).optional(),
  conductor: z.string().max(120).optional(),
  fechaTraslado: z.string().optional().nullable(),
  documento: z.string().max(60).optional(),
  instrucciones: z.string().max(1000).optional(),
  observacion: z.string().max(1000).optional(),
  items: z
    .array(z.object({
      productoId: z.string().min(1),
      cantidad: z.number().int().positive(),
      series: z.array(z.string().max(80)).max(5000).optional(),
      ubicacionOrigenId: z.string().optional(),
      ubicacionDestinoId: z.string().optional(),
      // Sin precio: el precio unitario solo se cambia en Productos (si llega, se ignora)
    }))
    .max(500),
});

export type DocumentoBody = z.infer<typeof documentoSchema>;

export function fechaONull(s?: string | null) {
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new ErrorNegocio("Fecha de traslado no válida");
  return d;
}

/**
 * Permisos por rol sobre un documento:
 *  - CONSULTA: nunca.  - Ajustes: solo ADMIN o SUPERVISOR.
 *  - ALMACENERO: el almacén que "pierde" (o el que recibe, en recepciones/ajustes de ingreso) debe ser el suyo.
 */
/** Rol a medida: solo los tipos de documento de sus pantallas (recepciones, transferencias, salidas). */
export function exigirModuloDocumento(u: UsuarioSesion, tipo: TipoMovimiento) {
  const m = MODULO_DE_DOCUMENTO[tipo];
  if (u.modulos && m && !u.modulos.includes(m)) {
    throw new ErrorNegocio(`Tu rol no tiene acceso a ${MODULOS.find((x) => x.id === m)?.label ?? m}`, 403);
  }
}

export function exigirPermisoDocumento(
  u: UsuarioSesion,
  tipo: TipoMovimiento,
  d: { almacenOrigenId?: string | null; almacenDestinoId?: string | null },
) {
  exigirModuloDocumento(u, tipo);
  if (u.rol === "CONSULTA") throw new ErrorNegocio("Tu rol es de solo lectura", 403);
  // Pirwa no usa ajustes de inventario (decisión del dueño): lo recibido por error se corrige con una salida y una nueva recepción
  if (tipo === "AJUSTE") throw new ErrorNegocio("Pirwa no usa ajustes de inventario: corrige con una salida y una nueva recepción", 403);
  if (u.rol === "TECNICO") throw new ErrorNegocio("Los documentos los registra el almacén o logística", 403);
  if (u.rol === "ALMACENERO") {
    const propio = tipo === "ENTRADA" ? d.almacenDestinoId : d.almacenOrigenId;
    if (!u.almacenId || propio !== u.almacenId) {
      throw new ErrorNegocio(`Solo puedes operar documentos de tu almacén (${u.almacenNombre ?? "sin asignar"})`, 403);
    }
  }
}
