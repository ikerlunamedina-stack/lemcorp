// Primeros pasos de una empresa nueva: qué tiene listo y qué falta, en el orden en que conviene hacerlo.
// Calculado al momento (sin guardar nada). Además permite crear varios almacenes de zona de una vez.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { nombresUnicos } from "@/lib/normalizar";
import { crearAlmacen, ErrorNegocio } from "@/lib/server/inventario";

export interface Paso { id: string; titulo: string; descripcion: string; hecho: boolean; estado: string; opcional?: boolean }

export async function primerosPasos(u: UsuarioSesion) {
  if (u.rol !== "ADMIN" && u.rol !== "SUPERVISOR") throw new ErrorNegocio("Solo el administrador o logística", 403);
  const e = u.empresaId;
  // Almacenes móviles de técnicos activos (con zona / con usuario técnico activo)
  const movil = { empresaId: e, activo: true, persona: { activo: true } };
  const [obras, productos, tecTotal, tecSinAlmacen, tecConAlmacen, tecConZona, tecConUsuario, operadores, equipo, recepciones] = await Promise.all([
    db.obra.findMany({
      where: { empresaId: e, activo: true }, orderBy: { createdAt: "asc" },
      select: { id: true, nombre: true, almacenes: { where: { activo: true, padreId: null, persona: null }, select: { id: true, nombre: true, codigo: true }, orderBy: { nombre: "asc" } } },
    }),
    db.producto.count({ where: { empresaId: e, activo: true } }),
    db.persona.count({ where: { empresaId: e, activo: true, tipo: "TECNICO" } }),
    db.persona.count({ where: { empresaId: e, activo: true, tipo: "TECNICO", almacenId: null } }),
    db.almacen.count({ where: movil }),
    db.almacen.count({ where: { ...movil, padreId: { not: null } } }),
    db.almacen.count({ where: { ...movil, usuarios: { some: { rol: "TECNICO", activo: true } } } }),
    db.socio.findMany({ where: { empresaId: e, activo: true, categoria: "CLIENTE" }, select: { nombre: true }, take: 5 }),
    db.usuario.count({ where: { empresaId: e, activo: true, rol: { in: ["ALMACENERO", "SUPERVISOR"] } } }),
    db.movimiento.count({ where: { empresaId: e, tipo: "ENTRADA", estado: "HECHO", legacyId: null } }),
  ]);
  const zonas = obras.reduce((s, o) => s + o.almacenes.length, 0);
  const pl = (n: number, s: string, p = `${s}s`) => `${n.toLocaleString("es-PE")} ${n === 1 ? s : p}`;
  const tecSinZona = tecConAlmacen - tecConZona;
  const estadoTecnicos = tecTotal
    ? [pl(tecTotal, "técnico"), tecSinAlmacen && `${tecSinAlmacen.toLocaleString("es-PE")} sin almacén`, tecSinZona && `${tecSinZona.toLocaleString("es-PE")} sin zona`].filter(Boolean).join(" · ")
    : "Sin técnicos";

  const pasos: Paso[] = [
    { id: "zonas", titulo: "Proyecto y almacenes de zona", hecho: zonas > 0, estado: zonas ? pl(zonas, "almacén de zona", "almacenes de zona") : "Sin almacenes de zona",
      descripcion: "Los almacenes donde recibes el material del operador (por ejemplo Almacén Norte, Almacén Sur). Cada técnico depende de uno." },
    { id: "operador", titulo: "Tu operador", hecho: operadores.length > 0, estado: operadores.length ? operadores.map((o) => o.nombre).join(", ") : "Sin registrar",
      descripcion: "La empresa que te entrega el material y a la que devuelves equipos (Claro, Movistar, Entel…)." },
    { id: "productos", titulo: "Catálogo de productos", hecho: productos > 0, estado: productos ? pl(productos, "producto") : "Sin productos",
      descripcion: "Materiales y equipos con su SKU, precio y si llevan serie. Se importan de un Excel." },
    // Hecho cuando todos los técnicos tienen su almacén móvil dentro de una zona
    { id: "tecnicos", titulo: "Técnicos con su almacén", hecho: tecConAlmacen > 0 && !tecSinAlmacen && !tecSinZona, estado: estadoTecnicos,
      descripcion: "Pega de un Excel apellidos y nombres, DNI y zona: Pirwa crea a cada técnico con su almacén móvil." },
    // Hecho cuando cada técnico con almacén tiene su usuario (así confirma él lo que recibe)
    { id: "usuarios", titulo: "Usuarios de los técnicos", hecho: tecConAlmacen > 0 && tecConUsuario >= tecConAlmacen,
      estado: tecConAlmacen ? `${tecConUsuario.toLocaleString("es-PE")} de ${pl(tecConAlmacen, "técnico")} con usuario` : "Sin técnicos con almacén",
      descripcion: "Para que llenen sus SOT en el celular y confirmen lo que reciben. Su usuario es su DNI." },
    { id: "equipo", titulo: "Tu equipo", hecho: equipo > 0, opcional: true, estado: equipo ? pl(equipo, "usuario") : "Solo tú",
      descripcion: "Almaceneros (cada uno en su almacén) y logística (aprueba, liquida SOT). Opcional si trabajas solo." },
    { id: "recepcion", titulo: "Primera recepción", hecho: recepciones > 0, estado: recepciones ? pl(recepciones, "recepción validada", "recepciones validadas") : "Sin recepciones",
      descripcion: "Registra el material que te entregó el operador con su guía: desde ahí ya puedes repartirlo a tus técnicos." },
  ];
  const obligatorios = pasos.filter((p) => !p.opcional);
  return {
    pasos,
    listos: obligatorios.filter((p) => p.hecho).length,
    total: obligatorios.length,
    obras: obras.map((o) => ({ id: o.id, nombre: o.nombre, zonas: o.almacenes })),
  };
}

/** Crea varios almacenes de zona en un proyecto (uno por nombre). Devuelve los creados y los que fallaron. */
export async function crearZonas(u: UsuarioSesion, obraId: string, nombres: string[]) {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador crea almacenes", 403);
  const lista = nombresUnicos(nombres);
  if (lista.length > 30) throw new ErrorNegocio("Máximo 30 almacenes a la vez");
  if (!lista.length) throw new ErrorNegocio("Escribe al menos un nombre");
  const creados: string[] = [];
  const errores: string[] = [];
  for (const nombre of lista) {
    try {
      const a = await crearAlmacen({ empresaId: u.empresaId, obraId, nombre, tipo: "PRINCIPAL" });
      creados.push(a.nombre);
    } catch (e) {
      errores.push(`${nombre}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { creados, errores };
}
