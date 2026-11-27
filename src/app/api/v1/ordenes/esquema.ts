// Validación de órdenes de trabajo y reglas por rol.
import { z } from "zod";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { ErrorNegocio } from "@/lib/server/inventario";

const opt = (max: number) => z.string().max(max).optional().nullable();
const linea = z.object({
  productoId: z.string().min(1),
  cantidad: z.number().int().positive(),
  series: z.array(z.string().max(80)).max(500).optional(),
});

export const otSchema = z.object({
  numero: opt(40),
  almacenId: z.string().min(1),
  ubicacionId: opt(80),
  servicioId: opt(80),
  clienteNombre: opt(160),
  clienteDocumento: opt(20),
  direccion: opt(240),
  fechaAtencion: z.string().optional().nullable(),
  numeroActa: opt(60),
  confirmacionServicio: opt(60),
  comentarios: opt(1000),
  observacionLogistica: opt(1000),
  materiales: z.array(linea).max(200).default([]),
  retiros: z.array(linea).max(200).default([]),
});

export const cargaSchema = z.object({
  filas: z.array(z.object({
    sot: z.string().max(40),
    tecnico: z.string().max(160),
    cliente: z.string().max(160).optional(),
    documento: z.string().max(20).optional(),
    direccion: z.string().max(240).optional(),
  })).min(1).max(5000),
});

export function fechaAtencion(s?: string | null) {
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new ErrorNegocio("Fecha de atención no válida");
  return d;
}

/** CONSULTA: solo lectura. ALMACENERO y TÉCNICO: solo liquidaciones de su almacén. */
export function exigirPermisoOT(u: UsuarioSesion, almacenId: string) {
  if (u.rol === "CONSULTA") throw new ErrorNegocio("Tu rol es de solo lectura", 403);
  if ((u.rol === "ALMACENERO" || u.rol === "TECNICO") && (!u.almacenId || u.almacenId !== almacenId)) {
    throw new ErrorNegocio(u.rol === "TECNICO" ? "Esta SOT no es tuya" : `Solo puedes operar liquidaciones de tu almacén (${u.almacenNombre ?? "sin asignar"})`, 403);
  }
}

/** Un técnico solo ve sus propias liquidaciones. */
export function exigirVerOT(u: UsuarioSesion, almacenId: string) {
  if (u.rol === "TECNICO" && u.almacenId !== almacenId) throw new ErrorNegocio("Esta SOT no es tuya", 403);
}
