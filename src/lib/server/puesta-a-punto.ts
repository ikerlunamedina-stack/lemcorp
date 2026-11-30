// Puesta a punto: lo que le falta configurar a la empresa para usar Pirwa al 100 %.
// Solo lee y cuenta; cada punto dice por qué importa y a dónde ir para corregirlo.
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { ErrorNegocio } from "@/lib/server/inventario";

export interface Punto {
  id: string; titulo: string; porQue: string; href: string; accion: string;
  n: number; /** "falta" = conviene corregir · "info" = solo para saber */ nivel: "falta" | "info"; ejemplos: string[];
}

export async function puestaAPunto(u: UsuarioSesion): Promise<Punto[]> {
  if (u.rol !== "ADMIN" && u.rol !== "SUPERVISOR") throw new ErrorNegocio("Solo el administrador o logística", 403);
  const e = u.empresaId;
  const [
    tecnicos, almacenesTec, usuariosTec, sinPrecio, sinCategoria, equiposSinMac, operadores, temporales, herramientas,
  ] = await Promise.all([
    db.persona.findMany({ where: { empresaId: e, tipo: "TECNICO", activo: true }, select: { nombre: true, documento: true, almacenId: true } }),
    db.almacen.findMany({ where: { empresaId: e, activo: true, OR: [{ padreId: { not: null } }, { persona: { isNot: null } }] }, select: { id: true, nombre: true, padreId: true, persona: { select: { nombre: true, activo: true } } } }),
    db.usuario.findMany({ where: { empresaId: e, rol: "TECNICO", activo: true }, select: { almacenId: true } }),
    db.producto.findMany({ where: { empresaId: e, activo: true, OR: [{ precio: null }, { precio: 0 }] }, select: { nombre: true }, take: 500 }),
    db.producto.findMany({ where: { empresaId: e, activo: true, OR: [{ categoria: null }, { categoria: "" }] }, select: { nombre: true }, take: 500 }),
    db.equipo.count({ where: { empresaId: e, estado: { not: "DESPACHADO" }, mac: null, cmMac: null, mtaMac: null } }),
    db.socio.count({ where: { empresaId: e, categoria: "CLIENTE", activo: true } }),
    db.usuario.findMany({ where: { empresaId: e, activo: true, debeCambiarPassword: true }, select: { nombre: true } }),
    db.producto.count({ where: { empresaId: e, activo: true, OR: [{ categoria: { startsWith: "herramienta", mode: "insensitive" } }, { categoria: { startsWith: "epp", mode: "insensitive" } }] } }),
  ]);

  const conUsuario = new Set(usuariosTec.map((x) => x.almacenId).filter(Boolean));
  const tecActivos = almacenesTec.filter((a) => a.persona?.activo !== false);
  const sinDni = tecnicos.filter((t) => !t.documento);
  const sinAlmacen = tecnicos.filter((t) => !t.almacenId);
  const sinZona = tecActivos.filter((a) => !a.padreId);
  const sinUsuario = tecActivos.filter((a) => !conUsuario.has(a.id));
  const nombres = (l: { nombre: string }[]) => l.slice(0, 4).map((x) => x.nombre);
  const nombreAlm = (l: typeof almacenesTec) => l.slice(0, 4).map((a) => a.persona?.nombre ?? a.nombre);

  const puntos: Punto[] = [
    {
      id: "operador", titulo: "Operador registrado", n: operadores ? 0 : 1, nivel: "falta", ejemplos: [],
      porQue: "Para recibir material del operador (Claro, Movistar…) y devolverle equipos, debe estar en Socios como «Cliente».",
      href: "/socios", accion: "Ir a Socios",
    },
    {
      id: "sin-almacen", titulo: "Técnicos sin almacén propio", n: sinAlmacen.length, nivel: "falta", ejemplos: nombres(sinAlmacen),
      porQue: "Sin su almacén no se le puede entregar material ni saber qué tiene en campo.",
      href: "/estructura", accion: "Crear sus almacenes",
    },
    {
      id: "sin-zona", titulo: "Técnicos sin almacén de zona", n: sinZona.length, nivel: "falta", ejemplos: nombreAlm(sinZona),
      porQue: "Sin zona no pueden pedir reabastecimiento ni devolver a su almacén, y no salen en el cuadre ni en las devoluciones.",
      href: "/estructura", accion: "Asignar zona",
    },
    {
      id: "sin-usuario", titulo: "Técnicos sin usuario en Pirwa", n: sinUsuario.length, nivel: "falta", ejemplos: nombreAlm(sinUsuario),
      porQue: "Sin usuario no pueden llenar sus SOT ni confirmar lo que reciben: el almacén valida por ellos y se pierde el control contra entregas no autorizadas.",
      href: "/usuarios", accion: "Crear usuarios",
    },
    {
      id: "sin-dni", titulo: "Técnicos sin DNI", n: sinDni.length, nivel: "falta", ejemplos: nombres(sinDni),
      porQue: "Con el DNI, al cargar SOT basta escribirlo y Pirwa pone el nombre del técnico.",
      href: "/estructura", accion: "Agregar DNI",
    },
    {
      id: "sin-precio", titulo: "Productos sin precio", n: sinPrecio.length, nivel: "falta", ejemplos: nombres(sinPrecio),
      porQue: "Cuentan como S/ 0 en el valor del stock, el consumo por SOT y el stock valorizado.",
      href: "/productos", accion: "Completar precios",
    },
    {
      id: "sin-categoria", titulo: "Productos sin categoría", n: sinCategoria.length, nivel: "info", ejemplos: nombres(sinCategoria),
      porQue: "La categoría ordena los reportes; «Herramientas» y «EPP» además activan el control de herramientas por técnico.",
      href: "/productos", accion: "Poner categorías",
    },
    {
      id: "herramientas", titulo: "Herramientas y EPP sin registrar", n: herramientas ? 0 : 1, nivel: "info", ejemplos: [],
      porQue: "Si entregas escaleras, fusionadoras, cascos…, créalos con categoría «Herramientas» o «EPP» para saber quién tiene qué.",
      href: "/productos", accion: "Ir a Productos",
    },
    {
      id: "sin-mac", titulo: "Equipos sin MAC", n: equiposSinMac, nivel: "info", ejemplos: [],
      porQue: "Con la MAC se puede buscar un router o ONT y cuadrar con el operador. Se completa pegando su Excel.",
      href: "/equipos", accion: "Completar MAC",
    },
    {
      id: "temporales", titulo: "Usuarios que no cambiaron su contraseña temporal", n: temporales.length, nivel: "info", ejemplos: nombres(temporales),
      porQue: "Entran con la contraseña que les dieron; deberían cambiarla en su primer ingreso.",
      href: "/usuarios", accion: "Ver usuarios",
    },
  ];
  return puntos;
}
