// Estructura de navegación única: la usan la barra superior, el menú móvil y las migas de pan.
import {
  ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BarChart3, Bell, Boxes, Building2, Calendar, ClipboardCheck, ClipboardList, Cpu,
  FileText, Gauge, Handshake, Hash, LayoutDashboard, ListTree, Network, Package, ScanLine, Settings, ShieldCheck, Sparkles,
  SlidersHorizontal, Smartphone, StickyNote, Tags, TrendingDown, Truck, Upload, UserCog, Warehouse, type LucideIcon,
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
}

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
  { label: "Dashboard", item: { href: "/", label: "Dashboard", icon: LayoutDashboard, permiso: "ver_dashboard", exact: true } },
  { label: "Inventario", item: { href: "/inventario", label: "Inventario", icon: Boxes, permiso: "ver_inventario" } },
  {
    label: "Operaciones",
    grupos: [
      {
        titulo: "Operaciones",
        items: [
          { href: "/recepciones", label: "Recepciones", icon: ArrowDownToLine, permiso: "ver_inventario", desc: "Ingresos al almacén" },
          { href: "/transferencias", label: "Transferencias", icon: ArrowLeftRight, permiso: "ver_despachos", desc: "Entre almacenes y contratas" },
          { href: "/salidas", label: "Salidas", icon: ArrowUpFromLine, permiso: "ver_despachos", desc: "Devoluciones y bajas" },
          { href: "/ajustes", label: "Ajustes de inventario", icon: SlidersHorizontal, permiso: "ver_inventario", desc: "Correcciones con motivo" },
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
          { href: "/despachos", label: "Despachos a técnicos", icon: Truck, permiso: "ver_despachos" },
          { href: "/pistolear", label: "Pistolear series", icon: ScanLine, permiso: "pistolear" },
          { href: "/movimientos", label: "Historial (sistema anterior)", icon: TrendingDown, permiso: "ver_despachos" },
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
          { href: "/catalogo", label: "Catálogo de productos", icon: Package, permiso: "ver_inventario" },
          { href: "/equipos", label: "Equipos", icon: Cpu, permiso: "ver_equipos" },
          { href: "/series", label: "Series", icon: Hash, permiso: "ver_equipos" },
          { href: "/precios", label: "Precios", icon: Tags, permiso: "ver_inventario" },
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
          { href: "/reportes", label: "Reportes", icon: BarChart3, permiso: "ver_dashboard" },
          { href: "/kpis", label: "KPIs", icon: Gauge, permiso: "ver_dashboard" },
          { href: "/reporte-semanal", label: "Reporte semanal", icon: ClipboardList, permiso: "ver_dashboard" },
          { href: "/alertas", label: "Alertas de stock", icon: Bell, permiso: "ver_notificaciones" },
          { href: "/auditoria", label: "Auditoría", icon: ShieldCheck, permiso: "ver_config" },
          { href: "/exportar", label: "Exportar datos", icon: FileText, permiso: "ver_inventario" },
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
          { href: "/usuarios", label: "Usuarios y roles", icon: UserCog, permiso: "gestionar_permisos" },
          { href: "/empresa", label: "Empresa", icon: Building2, permiso: "ver_empresa" },
          { href: "/config", label: "Configuración", icon: Settings, permiso: "ver_config" },
        ],
      },
      {
        titulo: "Herramientas",
        items: [
          { href: "/horario", label: "Horario", icon: Calendar, permiso: "ver_horario" },
          { href: "/bloc", label: "Bloc de notas", icon: StickyNote, permiso: "ver_bloc" },
          { href: "/ia", label: "Alana (asistente IA)", icon: Sparkles, permiso: "usar_ia" },
          { href: "/notificaciones", label: "Avisos", icon: Bell, permiso: "ver_notificaciones" },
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
