// Etiquetas, colores y configuración de cada clase de documento de operaciones.
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { Tono } from "@/components/lem/corp";

export type EstadoDoc = "BORRADOR" | "EN_REVISION" | "LISTO" | "HECHO" | "CANCELADO";
export type TipoMov = "ENTRADA" | "TRANSFERENCIA" | "SALIDA" | "AJUSTE";
export type TipoOperacionDoc =
  | "CONSIGNACION_ENTREGADA" | "DEVOLUCION_CONTRATA" | "ENTRE_ALMACENES" | "ENTRE_CONTRATAS"
  | "CONSIGNACION_RECIBIDA" | "COMPRA" | "REGULARIZACION"
  | "DEVOLUCION_CLIENTE" | "BAJA"
  | "AJUSTE_INVENTARIO"
  | "LIQUIDACION_OT";
export type MotivoAjusteDoc = "DIFERENCIA_INVENTARIO" | "MERMA" | "DANIO" | "OTRO";
export type ClaseDoc = "recepciones" | "transferencias" | "salidas" | "ajustes";

export const ESTADO_DOC: Record<EstadoDoc, { label: string; tone: Tono; desc: string }> = {
  BORRADOR: { label: "Borrador", tone: "neutral", desc: "En preparación, se puede editar" },
  EN_REVISION: { label: "En revisión", tone: "warn", desc: "Enviado a revisión: solo lectura, pendiente de aprobar" },
  LISTO: { label: "Aprobado", tone: "info", desc: "Aprobado, pendiente de validar" },
  HECHO: { label: "Hecho", tone: "ok", desc: "Validado: el stock ya se movió" },
  CANCELADO: { label: "Cancelado", tone: "danger", desc: "Anulado, no movió stock" },
};

export const TIPO_OPERACION: Record<TipoOperacionDoc, string> = {
  CONSIGNACION_ENTREGADA: "Consignación entregada",
  DEVOLUCION_CONTRATA: "Devolución de contrata",
  ENTRE_ALMACENES: "Transferencia entre almacenes",
  ENTRE_CONTRATAS: "Transferencia entre contratas",
  CONSIGNACION_RECIBIDA: "Consignación recibida",
  COMPRA: "Compra",
  REGULARIZACION: "Regularización",
  DEVOLUCION_CLIENTE: "Devolución a cliente",
  BAJA: "Baja de material",
  AJUSTE_INVENTARIO: "Ajuste de inventario",
  LIQUIDACION_OT: "Liquidación por OT",
};

export type EstadoOTDoc = "PENDIENTE" | "LISTA" | "LIQUIDADA" | "CANCELADA";
export const ESTADO_OT: Record<EstadoOTDoc, { label: string; tone: Tono; desc: string }> = {
  PENDIENTE: { label: "Por llenar", tone: "neutral", desc: "Cargada por logística: el técnico debe rellenarla y enviarla" },
  LISTA: { label: "En aprobación", tone: "warn", desc: "Enviada por el técnico: logística la revisa contra el acta" },
  LIQUIDADA: { label: "Liquidada", tone: "ok", desc: "Validada: salió lo instalado y entró lo retirado" },
  CANCELADA: { label: "Cancelada", tone: "danger", desc: "Anulada, no movió stock" },
};

export const MOTIVO_AJUSTE: Record<MotivoAjusteDoc, string> = {
  DIFERENCIA_INVENTARIO: "Diferencia de inventario",
  MERMA: "Merma",
  DANIO: "Daño / avería",
  OTRO: "Otro",
};

export interface ConfigClase {
  clase: ClaseDoc;
  tipo: TipoMov;
  titulo: string;
  singular: string;
  nuevo: string;
  descripcion: string;
  icon: LucideIcon;
  operaciones: TipoOperacionDoc[];
  /** ¿Tiene almacén de origen / destino en la cabecera? (los ajustes eligen uno) */
  origen: boolean;
  destino: boolean;
  /** Ruta de la importación antigua (si existe) */
  importar?: string;
}

export const CLASES: Record<ClaseDoc, ConfigClase> = {
  recepciones: {
    clase: "recepciones", tipo: "ENTRADA", titulo: "Recepciones", singular: "Recepción", nuevo: "Nueva recepción",
    descripcion: "Ingresos de material al almacén (consignación, compra o regularización).",
    icon: ArrowDownToLine, operaciones: ["CONSIGNACION_RECIBIDA", "COMPRA", "REGULARIZACION"], origen: false, destino: true,
    importar: "/recepciones/importar",
  },
  transferencias: {
    clase: "transferencias", tipo: "TRANSFERENCIA", titulo: "Transferencias", singular: "Transferencia", nuevo: "Nueva transferencia",
    descripcion: "Movimientos de stock entre almacenes, ubicaciones y contratas.",
    icon: ArrowLeftRight, operaciones: ["CONSIGNACION_ENTREGADA", "DEVOLUCION_CONTRATA", "ENTRE_ALMACENES", "ENTRE_CONTRATAS"], origen: true, destino: true,
    importar: "/transferencias/importar",
  },
  salidas: {
    clase: "salidas", tipo: "SALIDA", titulo: "Salidas", singular: "Salida", nuevo: "Nueva salida",
    descripcion: "Material que sale del inventario: devoluciones al cliente y bajas.",
    icon: ArrowUpFromLine, operaciones: ["DEVOLUCION_CLIENTE", "BAJA"], origen: true, destino: false,
  },
  ajustes: {
    clase: "ajustes", tipo: "AJUSTE", titulo: "Ajustes de inventario", singular: "Ajuste", nuevo: "Nuevo ajuste",
    descripcion: "Correcciones de stock con motivo (diferencias de inventario, mermas, daños).",
    icon: SlidersHorizontal, operaciones: ["AJUSTE_INVENTARIO"], origen: false, destino: false,
  },
};

export function fechaDoc(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Descarga filas como CSV (separador ;, UTF-8 con BOM para Excel). */
export function descargarCsv(nombre: string, cabeceras: string[], filas: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + [cabeceras, ...filas].map((f) => f.map(esc).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
