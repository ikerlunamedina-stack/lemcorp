// Copia de seguridad descargable de la empresa (la "D" de la tríada CIA: disponibilidad). Solo ADMIN.
// Un archivo JSON con lo esencial para no depender de un solo lugar: estructura, catálogo, stock, equipos, técnicos,
// socios, usuarios (SIN contraseñas ni sesiones), documentos y SOT del último año. Lo de otras empresas nunca entra.
// Descargarla queda en el historial y en el registro del sistema (es la forma más fácil de sacar todos los datos).
import type { UsuarioSesion } from "@/lib/auth-shared";
import { db } from "@/lib/db";
import { registrar } from "@/lib/server/auditoria";
import { registrarEvento } from "@/lib/server/eventos";
import { ErrorNegocio } from "@/lib/server/inventario";

const LIMITE_DOCUMENTOS = 20_000;

export async function respaldoEmpresa(u: UsuarioSesion) {
  if (u.rol !== "ADMIN") throw new ErrorNegocio("Solo el administrador descarga la copia de seguridad", 403);
  const e = u.empresaId;
  const desde = new Date(Date.now() - 365 * 86_400_000);
  const [empresa, obras, almacenes, ubicaciones, productos, stock, equipos, personas, socios, usuarios, roles, documentos, ordenes] = await Promise.all([
    db.empresa.findUnique({ where: { id: e }, select: { id: true, nombre: true, ruc: true, createdAt: true } }),
    db.obra.findMany({ where: { empresaId: e } }),
    db.almacen.findMany({ where: { empresaId: e } }),
    db.ubicacion.findMany({ where: { empresaId: e } }),
    db.producto.findMany({ where: { empresaId: e } }),
    db.stock.findMany({ where: { almacen: { empresaId: e } } }),
    db.equipo.findMany({ where: { empresaId: e } }),
    db.persona.findMany({ where: { empresaId: e } }),
    db.socio.findMany({ where: { empresaId: e } }),
    db.usuario.findMany({
      where: { empresaId: e },
      select: { id: true, nombre: true, usuario: true, email: true, rol: true, rolEmpresaId: true, almacenId: true, activo: true, ultimoAcceso: true, createdAt: true },
    }),
    db.rolEmpresa.findMany({ where: { empresaId: e } }),
    db.movimiento.findMany({ where: { empresaId: e, createdAt: { gte: desde } }, include: { items: true }, orderBy: { createdAt: "desc" }, take: LIMITE_DOCUMENTOS }),
    db.ordenTrabajo.findMany({ where: { empresaId: e, createdAt: { gte: desde } }, include: { materiales: true, retiros: true }, orderBy: { createdAt: "desc" }, take: LIMITE_DOCUMENTOS }),
  ]);
  await registrar(u, "Descargó la copia de seguridad", "Seguridad", { detalle: `${productos.length} productos · ${documentos.length} documentos · ${ordenes.length} SOT` });
  registrarEvento({ nivel: "aviso", tipo: "Descarga de copia de seguridad", detalle: `${documentos.length} documentos y ${ordenes.length} SOT del último año` }, u);
  return {
    formato: "pirwa-respaldo-v1",
    generado: new Date().toISOString(),
    generadoPor: u.nombre,
    aviso: "Contiene datos personales (técnicos, clientes de las SOT, usuarios). Guárdalo en un lugar seguro y no lo compartas.",
    empresa, obras, almacenes, ubicaciones, productos, stock, equipos, personas, socios, usuarios, roles,
    documentos, ordenes,
    totales: { productos: productos.length, almacenes: almacenes.length, equipos: equipos.length, documentos: documentos.length, sot: ordenes.length, usuarios: usuarios.length },
  };
}
