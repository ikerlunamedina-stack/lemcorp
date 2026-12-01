// /api/v1/estructura — Empresa del usuario → Obras → Almacenes
//  GET                       → árbol de la empresa del usuario (cualquier rol)
//  POST  { tipo: "obra", nombre, codigo? }                          (ADMIN)
//        { tipo: "almacen", obraId, nombre, tipoAlmacen?, codigo?, ruc?, razonSocial? }  (ADMIN)
//        { tipo: "ubicacion", almacenId, codigo, liquidable? }      (ADMIN)
//  PATCH { tipo, id, nombre?, activo?, padreId?, documento? }   → renombrar / activar / desactivar / cambiar zona / DNI del técnico
//        obra/almacén/empresa: ADMIN · persona (técnico): ADMIN o SUPERVISOR
// La empresa SIEMPRE se toma de la sesión, nunca del cliente.
import { registrar } from "@/lib/server/auditoria";
import { z } from "zod";
import { actualizarEntidad, asignarZona, crearAlmacen, crearObra, crearUbicacion, ErrorNegocio, obtenerEstructura, respuestaError } from "@/lib/server/inventario";
import { leerCuerpo } from "@/lib/server/api";
import { requerirUsuario } from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const crearSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("obra"), nombre: z.string().max(120), codigo: z.string().max(40).optional() }),
  z.object({
    tipo: z.literal("almacen"),
    obraId: z.string().min(1),
    nombre: z.string().max(120),
    tipoAlmacen: z.enum(["PRINCIPAL", "SECUNDARIO", "CONTRATISTA"]).optional(),
    codigo: z.string().max(12).optional(),
    ruc: z.string().max(20).optional(),
    razonSocial: z.string().max(160).optional(),
    padreId: z.string().optional().nullable(),
  }),
  z.object({ tipo: z.literal("ubicacion"), almacenId: z.string().min(1), codigo: z.string().max(12), liquidable: z.boolean().optional() }),
]);

const actualizarSchema = z.object({
  tipo: z.enum(["empresa", "obra", "almacen", "persona", "ubicacion"]),
  id: z.string().min(1),
  nombre: z.string().max(120).optional(),
  activo: z.boolean().optional(),
  /** Solo técnicos: DNI ("" o null lo borra) */
  documento: z.string().max(20).nullable().optional(),
  /** Solo almacenes: almacén de zona del que depende (null = ninguno) */
  padreId: z.string().nullable().optional(),
});

export async function GET() {
  try {
    const u = await requerirUsuario();
    return Response.json({ ok: true, empresas: await obtenerEstructura(u.empresaId) });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function POST(req: Request) {
  try {
    const u = await requerirUsuario("ADMIN");
    const d = await leerCuerpo(req, crearSchema);
    const creado =
      d.tipo === "obra"
        ? await crearObra({ empresaId: u.empresaId, nombre: d.nombre, codigo: d.codigo })
        : d.tipo === "ubicacion"
          ? await crearUbicacion({ empresaId: u.empresaId, almacenId: d.almacenId, codigo: d.codigo, liquidable: d.liquidable })
          : await crearAlmacen({
              empresaId: u.empresaId, obraId: d.obraId, nombre: d.nombre, tipo: d.tipoAlmacen,
              codigo: d.codigo, ruc: d.ruc, razonSocial: d.razonSocial, padreId: d.padreId,
            });
    await registrar(u, "Creó", d.tipo === "obra" ? "Proyecto" : d.tipo === "ubicacion" ? "Ubicación" : "Almacén", { id: creado.id, ref: "nombre" in creado ? creado.nombre : d.codigo });
    return Response.json({ ok: true, creado }, { status: 201 });
  } catch (e) {
    return respuestaError(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const d = await leerCuerpo(req, actualizarSchema);
    const u = d.tipo === "persona" ? await requerirUsuario("ADMIN", "SUPERVISOR") : await requerirUsuario("ADMIN");
    if (d.padreId !== undefined) {
      if (d.tipo !== "almacen") throw new ErrorNegocio("Solo un almacén puede depender de un almacén de zona");
      await asignarZona({ empresaId: u.empresaId, almacenId: d.id, padreId: d.padreId });
    }
    if (d.nombre === undefined && d.activo === undefined && d.documento === undefined) return Response.json({ ok: true });
    const actualizado = await actualizarEntidad({ ...d, empresaId: u.empresaId });
    await registrar(u, d.activo === false ? "Desactivó" : d.activo === true ? "Activó" : "Cambió", d.tipo === "obra" ? "Proyecto" : d.tipo === "persona" ? "Técnico" : d.tipo === "ubicacion" ? "Ubicación" : d.tipo === "empresa" ? "Empresa" : "Almacén", { id: d.id, ref: d.nombre ?? null, detalle: [d.nombre !== undefined ? "nombre" : "", d.documento !== undefined ? "DNI" : ""].filter(Boolean).join(", ") || null });
    return Response.json({ ok: true, actualizado });
  } catch (e) {
    return respuestaError(e);
  }
}
