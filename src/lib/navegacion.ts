// Estructura de navegación única: la usan la barra superior, el menú móvil y las migas de pan.
import {
  ArrowDownToLine, ArrowLeftRight, Clock, FileCheck, Fingerprint, ListTodo, Users, ArrowUpFromLine, BarChart3, Bell, Boxes, Building2, Calendar, ClipboardCheck, ClipboardList, Coins, Cpu,
  FileText, Flag, Gauge, Handshake, HardHat, Scale, Hash, History, LayoutDashboard, ListChecks, ListTree, Network, Package, ScanLine, Settings, ShieldCheck, Sparkles,
  Smartphone, StickyNote, Tags, TrendingDown, Truck, Undo2, Upload, UserCog, Warehouse, type LucideIcon,
} from "lucide-react";
import type { Permiso } from "@/lib/types";

export interface ItemNav {
  href: string;
  label: string;
  icon: LucideIcon;
  permiso: Permiso;
  exact?: boolean;
  /** Texto de ayuda en el desplegable */
  desc?: string;
  /** Pantalla del sistema anterior (datos en el blob JSON): oculta del menú salvo que se pida verla */
  heredado?: boolean;
}

/**
 * Las pantallas del sistema anterior siguen existiendo (se puede entrar por su dirección),
 * pero no salen en el menú. Para volver a mostrarlas: NEXT_PUBLIC_MOSTRAR_HEREDADAS=1.
 */
export const MOSTRAR_HEREDADAS = process.env.NEXT_PUBLIC_MOSTRAR_HEREDADAS === "1";
export const visibleEnMenu = (i: ItemNav) => !i.heredado || MOSTRAR_HEREDADAS;

export interface GrupoNav {
  titulo?: string;
  items: ItemNav[];
}

export interface SeccionNav {
  label: string;
  /** Enlace directo (sin desplegable) */
  item?: ItemNav;
  grupos?: GrupoNav[];
}

export const SECCIONES: SeccionNav[] = [
  { label: "Inicio", item: { href: "/", label: "Inicio", icon: LayoutDashboard, permiso: "ver_dashboard", exact: true } },
  { label: "Inventario", item: { href: "/inventario", label: "Inventario", icon: Boxes, permiso: "ver_inventario", heredado: true } },
  {
    label: "Operaciones",
    grupos: [
      {
        titulo: "Operaciones",
        items: [
          { href: "/recepciones", label: "Recepciones", icon: ArrowDownToLine, permiso: "ver_inventario", desc: "Ingresos al almacén" },
          { href: "/transferencias", label: "Transferencias", icon: ArrowLeftRight, permiso: "ver_despachos", desc: "Entre almacenes y contratas" },
          { href: "/salidas", label: "Salidas", icon: ArrowUpFromLine, permiso: "ver_despachos", desc: "Devoluciones y bajas" },
          { href: "/retirados", label: "Equipos por devolver", icon: Undo2, permiso: "ver_despachos", desc: "Retirados y averiados: al almacén y al operador" },
        ],
      },
      {
        titulo: "Liquidaciones",
        items: [
          { href: "/liquidaciones", label: "Liquidaciones", icon: ClipboardCheck, permiso: "ver_despachos", desc: "SOT por llenar, en aprobación y liquidadas" },
          { href: "/liquidaciones/cargar", label: "Cargar SOT", icon: Upload, permiso: "ver_despachos", desc: "Carga masiva desde Excel" },
          { href: "/tecnico", label: "Vista técnico", icon: Smartphone, permiso: "ver_despachos", desc: "Para el celular del técnico" },
          { href: "/liquidaciones/servicios", label: "Catálogo de servicios", icon: ListTree, permiso: "ver_despachos", desc: "Árbol de servicios por proyecto" },
        ],
      },
      {
        titulo: "Registro rápido",
        items: [
          { href: "/despachos", label: "Despachos a técnicos", icon: Truck, permiso: "ver_despachos", heredado: true },
          { href: "/pistolear", label: "Pistolear series", icon: ScanLine, permiso: "pistolear", desc: "Escanear series con lector o cámara" },
          { href: "/dashboard", label: "Dashboard (sistema anterior)", icon: LayoutDashboard, permiso: "ver_dashboard", heredado: true },
          { href: "/movimientos", label: "Historial (sistema anterior)", icon: TrendingDown, permiso: "ver_despachos", heredado: true },
        ],
      },
    ],
  },
  {
    label: "Maestros",
    grupos: [
      {
        items: [
          { href: "/estructura", label: "Proyectos y almacenes", icon: Network, permiso: "gestionar_personal", desc: "Zonas, técnicos y stock por almacén" },
          { href: "/productos", label: "Productos", icon: Package, permiso: "ver_inventario", desc: "Catálogo de materiales y equipos" },
          { href: "/catalogo", label: "Catálogo de productos", icon: Package, permiso: "ver_inventario", heredado: true },
          { href: "/equipos", label: "Equipos y series", icon: Cpu, permiso: "ver_equipos" },
          { href: "/equipos-anterior", label: "Equipos (sistema anterior)", icon: Cpu, permiso: "ver_equipos", heredado: true },
          { href: "/series", label: "Series", icon: Hash, permiso: "ver_equipos", heredado: true },
          { href: "/precios", label: "Precios", icon: Tags, permiso: "ver_inventario", heredado: true },
          { href: "/socios", label: "Socios", icon: Handshake, permiso: "ver_empresa", desc: "Clientes, proveedores y transportistas" },
        ],
      },
    ],
  },
  {
    label: "Reportes",
    grupos: [
      {
        items: [
          { href: "/stock", label: "Stock", icon: Warehouse, permiso: "ver_inventario", desc: "Centros de distribución y cuadrillas" },
          { href: "/kardex", label: "Kardex", icon: History, permiso: "ver_inventario", desc: "Entradas, salidas y saldo por producto" },
          { href: "/valorizado", label: "Stock valorizado", icon: Coins, permiso: "ver_inventario", desc: "Valor de cada almacén a una fecha (propio / consignado)" },
          { href: "/cuadre", label: "Cuadre por técnico", icon: Scale, permiso: "ver_despachos", desc: "Recibido, instalado y en poder de cada técnico" },
          { href: "/consumo", label: "Consumo por SOT", icon: ClipboardList, permiso: "ver_despachos", desc: "Instalado y retirado por SOT, valorizado" },
          { href: "/herramientas", label: "Herramientas y EPP", icon: HardHat, permiso: "ver_despachos", desc: "Qué tiene cada técnico y desde cuándo" },
          { href: "/reportes", label: "Reportes", icon: BarChart3, permiso: "ver_dashboard", heredado: true },
          { href: "/kpis", label: "KPIs", icon: Gauge, permiso: "ver_dashboard", heredado: true },
          { href: "/reporte-semanal", label: "Reporte semanal", icon: ClipboardList, permiso: "ver_dashboard", heredado: true },
          { href: "/alertas", label: "Alertas de stock", icon: Bell, permiso: "ver_notificaciones", heredado: true },
          { href: "/auditoria", label: "Auditoría", icon: ShieldCheck, permiso: "ver_config", heredado: true },
          { href: "/exportar", label: "Exportar datos", icon: FileText, permiso: "ver_inventario", heredado: true },
        ],
      },
    ],
  },
  {
    label: "Personal",
    grupos: [
      {
        items: [
          { href: "/asistencia", label: "Mi asistencia", icon: Fingerprint, permiso: "ver_dashboard", desc: "Marcar entrada y salida; mi horario" },
          { href: "/personal", label: "Asistencia del equipo", icon: Users, permiso: "gestionar_personal", desc: "Quién llegó, tardanzas, horas y ubicación" },
          { href: "/tareas", label: "Tareas", icon: ListTodo, permiso: "ver_dashboard", desc: "Mis tareas y su plazo; logística las asigna" },
          { href: "/personal/horarios", label: "Horarios por rol", icon: Clock, permiso: "gestionar_personal", desc: "Entrada, despacho y refrigerio de cada rol" },
          { href: "/personal/justificaciones", label: "Justificaciones", icon: FileCheck, permiso: "gestionar_personal", desc: "Tardanzas y faltas justificadas: aprobar o rechazar" },
        ],
      },
    ],
  },
  {
    label: "Sistema",
    grupos: [
      {
        titulo: "Administración",
        items: [
          { href: "/primeros-pasos", label: "Primeros pasos", icon: Flag, permiso: "gestionar_personal", desc: "Guía para dejar lista la empresa" },
          { href: "/puesta-a-punto", label: "Puesta a punto", icon: ListChecks, permiso: "gestionar_personal", desc: "Lo que falta configurar para usar Pirwa al 100 %" },
          { href: "/usuarios", label: "Usuarios y roles", icon: UserCog, permiso: "gestionar_permisos" },
          { href: "/historial", label: "Historial de cambios", icon: History, permiso: "gestionar_personal", desc: "Quién hizo qué y cuándo" },
          { href: "/seguridad", label: "Seguridad", icon: ShieldCheck, permiso: "gestionar_permisos", desc: "Sesiones abiertas, intentos fallidos y cuentas a revisar" },
          { href: "/empresa", label: "Empresa", icon: Building2, permiso: "ver_empresa", heredado: true },
          { href: "/config", label: "Configuración", icon: Settings, permiso: "ver_config" },
        ],
      },
      {
        titulo: "Herramientas",
        items: [
          { href: "/horario", label: "Horario", icon: Calendar, permiso: "ver_horario" },
          { href: "/bloc", label: "Bloc de notas", icon: StickyNote, permiso: "ver_bloc", heredado: true },
          { href: "/ia", label: "Alana (asistente IA)", icon: Sparkles, permiso: "usar_ia" },
          { href: "/notificaciones", label: "Avisos", icon: Bell, permiso: "ver_notificaciones", heredado: true },
        ],
      },
    ],
  },
];

export function itemsDeSeccion(s: SeccionNav): ItemNav[] {
  return s.item ? [s.item] : (s.grupos ?? []).flatMap((g) => g.items);
}

export function estaActivo(item: ItemNav, pathname: string | null) {
  if (!pathname) return false;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
}

/** Sección e ítem que corresponden a una ruta (para las migas de pan). */
export function ubicar(pathname: string | null): { seccion?: SeccionNav; item?: ItemNav } {
  // La coincidencia más específica gana (/liquidaciones/servicios antes que /liquidaciones)
  let mejor: { seccion?: SeccionNav; item?: ItemNav } = {};
  for (const s of SECCIONES) {
    for (const item of itemsDeSeccion(s)) {
      if (estaActivo(item, pathname) && item.href.length > (mejor.item?.href.length ?? -1)) mejor = { seccion: s, item };
    }
  }
  return mejor;
}

/** Rutas sin entrada en el menú */
export const ETIQUETAS_EXTRA: Record<string, string> = {
  "/cambiar-password": "Cambiar contraseña",
};
