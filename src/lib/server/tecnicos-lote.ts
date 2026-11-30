// Configuración de técnicos en lote (para no hacerlo uno por uno):
//  1. Completar desde Excel: Técnico (nombre, código de su almacén o DNI) · DNI · Zona (código o nombre del almacén de zona).
//  2. Crear usuarios: uno por técnico con almacén y DNI que todavía no tiene usuario (usuario = su DNI, contraseña temporal).
// Con `guardar = false` solo revisa y dice qué pasaría con cada fila.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { dniValido, limpiarDni } from "@/lib/dni";
import { normalizarNombre } from "@/lib/normalizar";
import { asignarZona, ErrorNegocio } from "@/lib/server/inventario";
import { crearUsuario } from "@/lib/server/usuarios";

export interface FilaTecnico { tecnico: string; dni?: string; zona?: string }
export type EstadoFila = "actualiza" | "sin_cambios" | "no_encontrado" | "zona_no_encontrada" | "sin_almacen" | "dni_invalido" | "dni_repetido" | "repetido";

function exigirAdmin(u: UsuarioSesion) {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador configura técnicos en lote", 403);
}

export async function completarTecnicos(u: UsuarioSesion, filas: FilaTecnico[], guardar: boolean) {
  exigirAdmin(u);
  const [personas, almacenes] = await Promise.all([
    db.persona.findMany({ where: { empresaId: u.empresaId }, select: { id: true, nombre: true, nombreNorm: true, documento: true, almacenId: true } }),
    db.almacen.findMany({ where: { empresaId: u.empresaId, activo: true }, select: { id: true, nombre: true, nombreNorm: true, codigo: true, obraId: true, padreId: true, persona: { select: { id: true } } } }),
  ]);
  const almPorId = new Map(almacenes.map((a) => [a.id, a]));
  const porCodigo = new Map(almacenes.filter((a) => a.codigo).map((a) => [a.codigo!.toUpperCase(), a]));
  const zonas = almacenes.filter((a) => !a.persona && !a.padreId);
  const personaPor = (t: string) => {
    const s = t.trim();
    const alm = porCodigo.get(s.toUpperCase());
    if (alm?.persona) return personas.find((p) => p.id === alm.persona!.id);
    const dni = limpiarDni(s);
    return personas.find((p) => p.nombreNorm === normalizarNombre(s)) ?? (dni ? personas.find((p) => p.documento === dni) : undefined);
  };
  const dnisUsados = new Map(personas.filter((p) => p.documento).map((p) => [p.documento!, p.id]));
  const vistas = new Set<string>();
  const cambios: { personaId: string; documento?: string; almacenId?: string; padreId?: string }[] = [];

  const resultados = filas.map((f) => {
    const base = { tecnico: f.tecnico, dni: f.dni ?? "", zona: f.zona ?? "" };
    const p = personaPor(f.tecnico);
    if (!p) return { ...base, estado: "no_encontrado" as EstadoFila, detalle: "No hay un técnico con ese nombre, código o DNI" };
    if (vistas.has(p.id)) return { ...base, estado: "repetido" as EstadoFila, detalle: "El técnico se repite en la carga" };
    vistas.add(p.id);
    const cambio: (typeof cambios)[number] = { personaId: p.id };
    const que: string[] = [];
    if (f.dni?.trim()) {
      const dni = limpiarDni(f.dni);
      if (!dniValido(dni)) return { ...base, estado: "dni_invalido" as EstadoFila, detalle: `DNI no válido: ${f.dni}` };
      const otro = dnisUsados.get(dni);
      if (otro && otro !== p.id) return { ...base, estado: "dni_repetido" as EstadoFila, detalle: `El DNI ${dni} ya es de ${personas.find((x) => x.id === otro)?.nombre ?? "otro técnico"}` };
      if (p.documento !== dni) { cambio.documento = dni; que.push("DNI"); dnisUsados.set(dni, p.id); }
    }
    if (f.zona?.trim()) {
      const alm = p.almacenId ? almPorId.get(p.almacenId) : undefined;
      if (!alm) return { ...base, estado: "sin_almacen" as EstadoFila, detalle: "Primero crea su almacén móvil" };
      const z = f.zona.trim();
      const zona = zonas.find((a) => a.obraId === alm.obraId && (a.codigo?.toUpperCase() === z.toUpperCase() || a.nombreNorm === normalizarNombre(z)));
      if (!zona) return { ...base, estado: "zona_no_encontrada" as EstadoFila, detalle: `No hay un almacén de zona «${z}» en su proyecto` };
      if (alm.padreId !== zona.id) { cambio.almacenId = alm.id; cambio.padreId = zona.id; que.push(`zona ${zona.nombre}`); }
    }
    if (!que.length) return { ...base, estado: "sin_cambios" as EstadoFila, detalle: `${p.nombre}: ya tenía esos datos` };
    cambios.push(cambio);
    return { ...base, estado: "actualiza" as EstadoFila, detalle: `${p.nombre}: ${que.join(" y ")}` };
  });

  if (guardar) {
    for (const c of cambios) {
      if (c.documento) await db.persona.update({ where: { id: c.personaId }, data: { documento: c.documento } });
      if (c.almacenId && c.padreId) await asignarZona({ empresaId: u.empresaId, almacenId: c.almacenId, padreId: c.padreId });
    }
  }
  return { resultados, porActualizar: cambios.length, actualizados: guardar ? cambios.length : 0 };
}

/** Técnicos con almacén y sin usuario: se les crea uno con su DNI como usuario y una contraseña temporal. */
export async function crearUsuariosTecnicos(u: UsuarioSesion, guardar: boolean) {
  exigirAdmin(u);
  const [almacenes, conUsuario] = await Promise.all([
    db.almacen.findMany({
      where: { empresaId: u.empresaId, activo: true, persona: { activo: true } },
      select: { id: true, nombre: true, persona: { select: { nombre: true, documento: true } } },
      orderBy: { nombre: "asc" },
    }),
    db.usuario.findMany({ where: { empresaId: u.empresaId, rol: "TECNICO" }, select: { almacenId: true } }),
  ]);
  const yaTienen = new Set(conUsuario.map((x) => x.almacenId));
  const pendientes = almacenes.filter((a) => !yaTienen.has(a.id));
  const sinDni = pendientes.filter((a) => !a.persona?.documento).map((a) => a.persona!.nombre);
  const candidatos = pendientes.filter((a) => a.persona?.documento);
  // El usuario es único en todo Pirwa: si el DNI ya está tomado como usuario, ese técnico se salta
  const tomados = new Set((await db.usuario.findMany({ where: { usuario: { in: candidatos.map((a) => a.persona!.documento!.toLowerCase()) } }, select: { usuario: true } })).map((x) => x.usuario));
  const propuesta = candidatos.map((a) => ({ almacenId: a.id, nombre: a.persona!.nombre, usuario: a.persona!.documento!.toLowerCase(), ocupado: tomados.has(a.persona!.documento!.toLowerCase()) }));

  if (!guardar) return { propuesta, sinDni, creados: [] as { nombre: string; usuario: string; password: string }[] };
  const creados: { nombre: string; usuario: string; password: string }[] = [];
  const errores: string[] = [];
  for (const p of propuesta.filter((x) => !x.ocupado)) {
    try {
      const r = await crearUsuario(u, { nombre: p.nombre, usuario: p.usuario, rol: "TECNICO", almacenId: p.almacenId });
      creados.push({ nombre: p.nombre, usuario: p.usuario, password: r.passwordTemporal });
    } catch (e) {
      errores.push(`${p.nombre}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { propuesta, sinDni, creados, errores };
}
