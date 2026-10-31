"use client";

import { useMemo, useState, useEffect } from "react";
import {
  Download,
  AlertTriangle,
  Settings,
  ChevronLeft,
  ChevronRight,
  Clock,
  TrendingUp,
  Package,
  Boxes,
  DollarSign,
  Filter,
  Plus,
  Pencil,
  Trash2,
  Loader2,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { parseNum, fmtNum } from "@/lib/num";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuroraSearchInput } from "@/components/lem/aurora-search-input";
import { motion, AnimatePresence } from "framer-motion";
import { useCountUp } from "@/lib/hooks/use-count-up";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/lem/use-confirm";

/** Categorías predefinidas para el catálogo del almacén */
const CATEGORIAS = [
  "Equipo",
  "Ferretería",
  "Cables",
  "Fibra",
  "Conectores",
  "Insumos",
  "Herramientas",
  "Otro",
] as const;

const ICON_PROPS = { strokeWidth: 1.5 } as const;

export function InventarioView() {
  const { confirm, ConfirmDialog } = useConfirm();
  const products = useStore((s) => s.products);
  const findProductBySku = useStore((s) => s.findProductBySku);
  const entradas = useStore((s) => s.entradas);
  const despachos = useStore((s) => s.despachos);
  const exportInventarioExcel = useStore((s) => s.exportInventarioExcel);
  const addProduct = useStore((s) => s.addProduct);
  const updateProduct = useStore((s) => s.updateProduct);
  const deleteProduct = useStore((s) => s.deleteProduct);
  const { toast } = useToast();

  // ─── Dialog Añadir / Editar producto ───
  const [prodDialogOpen, setProdDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fSku, setFSku] = useState("");
  const [fName, setFName] = useState("");
  const [fQty, setFQty] = useState("");
  const [fMin, setFMin] = useState("");
  const [fMaxStock, setFMaxStock] = useState("");
  const [fUdm, setFUdm] = useState("");
  const [fPrecio, setFPrecio] = useState("");
  const [fCategoria, setFCategoria] = useState("");

  const openCreate = () => {
    setEditingId(null);
    setFSku(""); setFName(""); setFQty(""); setFMin(""); setFMaxStock(""); setFUdm(""); setFPrecio(""); setFCategoria("");
    setProdDialogOpen(true);
  };

  const openEdit = (p: typeof products[number]) => {
    setEditingId(p.id);
    setFSku(p.sku);
    setFName(p.name);
    setFQty(String(p.quantity));
    setFMin(p.minStock ? String(p.minStock) : "");
    setFMaxStock(p.maxStock ? String(p.maxStock) : "");
    setFUdm(p.udm ?? "");
    setFPrecio(p.precio ? String(p.precio) : "");
    setFCategoria(p.categoria ?? "");
    setProdDialogOpen(true);
  };

  const handleSaveProduct = () => {
    const sku = fSku.trim();
    const name = fName.trim();
    if (!sku || !name) {
      toast({ title: "Faltan datos", description: "SKU y nombre son obligatorios", variant: "destructive" });
      return;
    }
    const qty = parseInt(fQty, 10) || 0;
    const min = fMin ? parseInt(fMin, 10) : undefined;
    const maxStock = fMaxStock ? parseInt(fMaxStock, 10) : undefined;
    const udm = fUdm.trim() || undefined;
    const precio = fPrecio ? parseFloat(fPrecio) : undefined;
    const categoria = fCategoria.trim() || undefined;

    // Validar SKU duplicado al crear
    if (!editingId) {
      const existente = findProductBySku(sku);
      if (existente) {
        toast({ title: "SKU duplicado", description: `Ya existe "${existente.name}" con ese SKU`, variant: "destructive" });
        return;
      }
      const id = addProduct(sku, name, qty, min, udm, precio, categoria, maxStock);
      if (id) {
        toast({ title: "Producto añadido", description: `${sku} · ${name} · ${qty} und` });
        setProdDialogOpen(false);
      } else {
        toast({ title: "No se pudo añadir", variant: "destructive" });
      }
    } else {
      updateProduct(editingId, { sku, name, quantity: qty, minStock: min, maxStock, udm, precio, categoria });
      toast({ title: "Producto actualizado", description: `${sku} · ${name}` });
      setProdDialogOpen(false);
    }
  };

  const handleDeleteProduct = async (p: typeof products[number]) => {
    const ok = await confirm({
      title: "Eliminar producto",
      description: `¿Eliminar "${p.name}" (${p.sku}) del catálogo?`,
      details: `Stock actual: ${p.quantity} unidades\n\nEsto quita el producto del catálogo. Los despachos e historial no se borran.`,
      critical: p.quantity > 0,
    });
    if (ok) {
      deleteProduct(p.id);
      toast({ title: "Producto eliminado", description: `${p.sku} · ${p.name}` });
    }
  };

  const [query, setQuery] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "bajo" | "agotados" | "sinMin" | "ok" | "sobrecargado">("todos");
  const [tab, setTab] = useState<"inventario" | "recomendaciones" | "entradas">("inventario");
  const [pagina, setPagina] = useState(1);
  const PRODUCTOS_POR_PAGINA = 15;


  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return [...products]
      .sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true }))
      .filter((p) => {
        if (q && !(p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))) return false;
        if (filtro === "agotados") return p.quantity === 0;
        if (filtro === "bajo") return !!p.minStock && p.minStock > 0 && p.quantity > 0 && p.quantity <= p.minStock;
        if (filtro === "sobrecargado") return !!p.maxStock && p.maxStock > 0 && p.quantity > p.maxStock;
        if (filtro === "sinMin") return !p.minStock || p.minStock === 0;
        if (filtro === "ok") return !!p.minStock && p.minStock > 0 && p.quantity > p.minStock;
        return true; // "todos"
      });
  }, [products, query, filtro]);

  // Resetear página a 1 cuando cambian los filtros o el query
  useEffect(() => {
    setPagina(1);
  }, [query, filtro, products]);

  // Cálculo de paginación: productos a mostrar en la página actual
  const totalPaginas = Math.max(1, Math.ceil(filtered.length / PRODUCTOS_POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const indiceInicio = (paginaActual - 1) * PRODUCTOS_POR_PAGINA;
  const paginaProductos = filtered.slice(indiceInicio, indiceInicio + PRODUCTOS_POR_PAGINA);

  const totalUnidades = useMemo(() => products.reduce((s, p) => s + p.quantity, 0), [products]);

  // ─── KPIs superiores ───
  const kpis = useMemo(() => {
    const valor = products.reduce((s, p) => s + (p.precio || 0) * p.quantity, 0);
    const bajoStock = products.filter((p) => !!p.minStock && p.minStock > 0 && p.quantity > 0 && p.quantity <= p.minStock).length;
    const agotados = products.filter((p) => p.quantity === 0).length;
    const sinMin = products.filter((p) => !p.minStock || p.minStock === 0).length;
    const ok = products.filter((p) => !!p.minStock && p.minStock > 0 && p.quantity > p.minStock).length;
    return { valor, bajoStock, agotados, sinMin, ok };
  }, [products]);

  // ─── Última entrada por SKU (para columna "Últ. entrada") ───
  const lastEntradaBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entradas) {
      const cur = map.get(e.sku);
      if (cur === undefined || e.fecha > cur) map.set(e.sku, e.fecha);
    }
    return map;
  }, [entradas]);

  // ─── Recomendaciones Inteligentes ───
  const recomendaciones = useMemo(() => {
    const ahora = Date.now();
    const dias30 = ahora - 30 * 86400_000;

    // 1. Reponer urgentemente (agotados o bajo stock, con cálculo sugerido)
    const reponer = products
      .filter((p) => !!p.minStock && p.minStock > 0 && p.quantity <= p.minStock)
      .map((p) => {
        const consumo30 = despachos
          .filter((d) => d.sku === p.sku && d.fecha >= dias30)
          .reduce((s, d) => s + d.cantidad, 0);
        const consumoDiario = consumo30 / 30;
        const sugerido = Math.max(0, Math.ceil(p.minStock! * 2 + consumoDiario * 14 - p.quantity));
        return { ...p, consumo30, consumoDiario, sugerido };
      })
      .sort((a, b) => a.quantity / Math.max(a.minStock!, 1) - b.quantity / Math.max(b.minStock!, 1));

    // 2. Sin mínimo definido
    const sinMinimo = products.filter((p) => !p.minStock || p.minStock === 0);

    // 3. Stock sin movimiento (> 30 días sin despachos y con stock)
    const sinMovimiento = products
      .filter((p) => {
        if (p.quantity <= 0) return false;
        const ultimoDespacho = despachos
          .filter((d) => d.sku === p.sku)
          .sort((a, b) => b.fecha - a.fecha)[0];
        if (!ultimoDespacho) return true;
        return ultimoDespacho.fecha < dias30;
      })
      .slice(0, 5);

    // 4. Top 5 productos más consumidos últimos 30 días
    const consumoPorSku = new Map<string, { sku: string; nombre: string; unidades: number; eventos: number }>();
    for (const d of despachos) {
      if (d.fecha < dias30) continue;
      const cur = consumoPorSku.get(d.sku) ?? { sku: d.sku, nombre: d.producto || d.sku, unidades: 0, eventos: 0 };
      cur.unidades += d.cantidad;
      cur.eventos += 1;
      consumoPorSku.set(d.sku, cur);
    }
    const topConsumo = Array.from(consumoPorSku.values()).sort((a, b) => b.unidades - a.unidades).slice(0, 5);

    return { reponer, sinMinimo, sinMovimiento, topConsumo, ahora };
  }, [products, despachos]);

  // Helper: "hace X días" para fechas relativas
  const fmtRelativo = (ts: number | undefined) => {
    if (!ts) return "—";
    const dias = Math.floor((Date.now() - ts) / 86400_000);
    if (dias <= 0) return "hoy";
    if (dias === 1) return "hace 1 día";
    if (dias < 30) return `hace ${dias} días`;
    const meses = Math.floor(dias / 30);
    return meses === 1 ? "hace 1 mes" : `hace ${meses} meses`;
  };

  // ─── Count-up (spring Apple/iOS) para los 6 KPIs superiores ───
  const animCatalogo = useCountUp(products.length);
  const animUnidades = useCountUp(totalUnidades);
  const animValor = useCountUp(kpis.valor);
  const animBajoStock = useCountUp(kpis.bajoStock);
  const animAgotados = useCountUp(kpis.agotados);
  const animSinMin = useCountUp(kpis.sinMin);

  return (
    <div className="select-text px-6 py-6 anim-fade-in">
      {/* Header */}
      <header className="anim-slide-up mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Inventario</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {products.length} producto(s) · {fmtNum(totalUnidades)} unidades
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Buscador con efecto Aurora Boreal */}
          <AuroraSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Buscar SKU o producto…"
            placeholderFocused="Escribe para filtrar…"
            className="w-56"
          />
          <motion.div
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 300, damping: 15 }}
            className="inline-block"
          >
            <Button
              variant="outline"
              onClick={() => exportInventarioExcel()}
              className="h-9 rounded-lg border-border bg-background px-3.5 text-[13px] font-medium hover:bg-muted"
            >
              <Download className="mr-1.5 h-4 w-4" {...ICON_PROPS} /> Exportar
            </Button>
          </motion.div>
          {/* Botón Añadir producto — CRUD completo en el inventario */}
          <motion.div
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 300, damping: 15 }}
            className="inline-block"
          >
            <Button
              onClick={openCreate}
              className="h-9 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background shadow-none hover:bg-foreground/90"
            >
              <Plus className="mr-1.5 h-4 w-4" {...ICON_PROPS} /> Añadir producto
            </Button>
          </motion.div>
        </div>
      </header>

      {/* Pestañas: Inventario | Recomendaciones | Entradas */}
      <div className="anim-slide-up mb-3 flex items-center gap-1 border-b border-border">
        {([
          ["inventario", "Inventario", products.length],
          ["recomendaciones", "Recomendaciones", (recomendaciones.reponer.length + recomendaciones.sinMinimo.length + recomendaciones.sinMovimiento.length)],
          ["entradas", "Entradas", entradas.length],
        ] as const).map(([key, label, count]) => (
          <motion.button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              "relative inline-flex h-9 items-center gap-2 px-3.5 text-[13px] font-medium transition-colors",
              tab === key ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                tab === key ? "bg-foreground text-background" : "bg-muted text-muted-foreground",
              )}
            >
              {count}
            </span>
            {tab === key && (
              <motion.span
                layoutId="tab-indicator"
                className="absolute inset-x-0 -bottom-px h-0.5 bg-foreground"
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
              />
            )}
          </motion.button>
        ))}
      </div>

      {/* ─── TAB: INVENTARIO (KPIs + chips + tabla) ─── */}
      <AnimatePresence mode="wait">
      {tab === "inventario" && (
        <motion.div
          key="inventario"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] as const }}
        >
      {/* KPIs superiores — entrada escalonada con stagger delay */}
      <div className="sticky-kpis mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {/* 1. Productos en catálogo */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="press-card anim-slide-up rounded-xl border border-border bg-card p-3 text-card-foreground"
          style={{ animationDelay: "0ms" }}
        >
          <div className="flex items-center gap-1.5">
            <Package className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Catálogo</p>
          </div>
          <p className="tabular mt-1 text-2xl font-bold tabular-nums text-foreground">{fmtNum(animCatalogo)}</p>
        </motion.div>
        {/* 2. Unidades totales */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="press-card anim-slide-up rounded-xl border border-border bg-card p-3 text-card-foreground"
          style={{ animationDelay: "60ms" }}
        >
          <div className="flex items-center gap-1.5">
            <Boxes className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Unidades</p>
          </div>
          <p className="tabular mt-1 text-2xl font-bold tabular-nums text-foreground">{fmtNum(animUnidades)}</p>
        </motion.div>
        {/* 3. Valor del inventario */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="press-card anim-slide-up rounded-xl border border-border bg-card p-3 text-card-foreground"
          style={{ animationDelay: "120ms" }}
        >
          <div className="flex items-center gap-1.5">
            <DollarSign className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Valor</p>
          </div>
          <p className="tabular mt-1 text-2xl font-bold tabular-nums text-foreground">
            S/ {animValor.toLocaleString("es-PE", { maximumFractionDigits: 0 })}
          </p>
        </motion.div>
        {/* 4. Bajo stock — pulse dot si hay alerta */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="press-card anim-slide-up rounded-xl border border-border bg-card p-3 text-card-foreground"
          style={{ animationDelay: "180ms" }}
        >
          <div className="flex items-center gap-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Bajo stock</p>
            {kpis.bajoStock > 0 && <span className="anim-pulse-dot h-2 w-2 rounded-full bg-amber-500" />}
          </div>
          <p className="tabular mt-1 text-2xl font-bold tabular-nums text-foreground">{fmtNum(animBajoStock)}</p>
        </motion.div>
        {/* 5. Agotados — pulse dot si hay alerta */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="press-card anim-slide-up rounded-xl border border-border bg-card p-3 text-card-foreground"
          style={{ animationDelay: "240ms" }}
        >
          <div className="flex items-center gap-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Agotados</p>
            {kpis.agotados > 0 && <span className="anim-pulse-dot h-2 w-2 rounded-full bg-destructive" />}
          </div>
          <p className="tabular mt-1 text-2xl font-bold tabular-nums text-foreground">{fmtNum(animAgotados)}</p>
        </motion.div>
        {/* 6. Sin mínimo */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="press-card anim-slide-up rounded-xl border border-border bg-card p-3 text-card-foreground"
          style={{ animationDelay: "300ms" }}
        >
          <div className="flex items-center gap-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sin mínimo</p>
            {kpis.sinMin > 0 && <span className="anim-pulse-dot h-2 w-2 rounded-full bg-amber-500" />}
          </div>
          <p className="tabular mt-1 text-2xl font-bold tabular-nums text-foreground">{fmtNum(animSinMin)}</p>
        </motion.div>
      </div>

      {/* Chips de filtro por estado */}
      <div className="anim-slide-up mb-4 flex flex-wrap items-center gap-2">
        <Filter className="h-3.5 w-3.5 text-muted-foreground" {...ICON_PROPS} />
        {([
          ["todos", "Todos", products.length],
          ["bajo", "Bajo stock", kpis.bajoStock],
          ["agotados", "Agotados", kpis.agotados],
          ["sobrecargado", "Sobrecargado", products.filter((p) => !!p.maxStock && p.maxStock > 0 && p.quantity > p.maxStock).length],
          ["sinMin", "Sin mínimo", kpis.sinMin],
          ["ok", "OK", kpis.ok],
        ] as const).map(([key, label, count]) => (
          <motion.button
            key={key}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 300, damping: 15 }}
            onClick={() => setFiltro(key)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors",
              filtro === key
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-foreground hover:bg-muted",
            )}
          >
            {label}
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                filtro === key ? "bg-background/20 text-background" : "bg-muted text-muted-foreground",
              )}
            >
              {count}
            </span>
          </motion.button>
        ))}
      </div>

      {/* Tabla inventario */}
      {filtered.length === 0 ? (
        <div className="anim-fade-in rounded-lg border border-dashed border-border bg-background px-4 py-16 text-center text-[13px] text-muted-foreground">
          {products.length === 0 ? (
            "No hay productos en el inventario. Ingresa materiales desde la página de Recepciones."
          ) : (
            <div className="space-y-2">
              <p>Sin coincidencias para el filtro.</p>
              <button
                onClick={() => { setQuery(""); setFiltro("todos"); }}
                className="rounded-lg border border-border bg-background px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
              >
                Limpiar filtros
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="anim-slide-up overflow-x-auto scroll-thin rounded-lg border border-border bg-background">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 font-medium">Producto</th>
                <th className="px-4 py-2.5 text-right font-medium">Stock</th>
                <th className="px-4 py-2.5 text-right font-medium">Mín</th>
                <th className="px-4 py-2.5 text-right font-medium">Máx</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
                <th className="px-4 py-2.5 font-medium">Categoría</th>
                <th className="px-4 py-2.5 text-right font-medium">Precio</th>
                <th className="px-4 py-2.5 font-medium">Últ. entrada</th>
                <th className="px-4 py-2.5 font-medium">UdM</th>
                <th className="px-2 py-2.5 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <AnimatePresence>
                {paginaProductos.map((p, idx) => {
                const bajo = p.minStock !== undefined && p.minStock > 0 && p.quantity <= p.minStock;
                const agotado = p.quantity === 0;
                const sinMin = !p.minStock || p.minStock === 0;
                const ok = !sinMin && p.quantity > (p.minStock ?? 0);
                const sobrecargado = p.maxStock !== undefined && p.maxStock > 0 && p.quantity > p.maxStock;
                return (
                  <motion.tr
                    key={p.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, delay: idx * 0.02 }}
                    className="anim-fade-in group transition-colors duration-200 hover:bg-muted/50"
                    style={{ animationDelay: `${idx * 25}ms` }}
                  >
                    <td className="px-4 py-3">
                      <span className="font-mono text-[12px] text-foreground">{p.sku}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-foreground">{p.name}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center justify-end gap-1.5 tabular-nums text-foreground">
                        {bajo && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-destructive"
                            aria-label="stock bajo mínimo"
                            title="Stock bajo el mínimo"
                          />
                        )}
                        {fmtNum(p.quantity)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {p.minStock ? fmtNum(p.minStock) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {p.maxStock ? fmtNum(p.maxStock) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {agotado ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-medium text-destructive">
                          <span className="anim-pulse-dot h-1.5 w-1.5 rounded-full bg-destructive" /> Agotado
                        </span>
                      ) : sobrecargado ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-600">
                          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" /> Sobrecargado
                        </span>
                      ) : sinMin ? (
                        <span className="text-[11px] text-muted-foreground">— Sin mínimo</span>
                      ) : bajo ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600">
                          <span className="anim-pulse-dot h-1.5 w-1.5 rounded-full bg-amber-500" /> Bajo
                        </span>
                      ) : ok ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> OK
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-muted-foreground">
                      {p.categoria || "—"}
                    </td>
                    <td className="px-4 py-3 text-right text-[12px] tabular-nums text-muted-foreground">
                      {p.precio ? `S/ ${p.precio.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-muted-foreground">
                      {fmtRelativo(lastEntradaBySku.get(p.sku))}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-muted-foreground">{p.udm ?? "—"}</td>
                    <td className="px-2 py-3 text-right">
                      <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          onClick={() => openEdit(p)}
                          title="Editar producto"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" {...ICON_PROPS} />
                        </button>
                        <button
                          onClick={() => handleDeleteProduct(p)}
                          title="Eliminar producto"
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" {...ICON_PROPS} />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      )}

      {/* Controles de paginación — solo si hay más de 1 página */}
      {filtered.length > PRODUCTOS_POR_PAGINA && (
        <div className="anim-slide-up mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-[12px] text-muted-foreground">
            Mostrando <span className="font-semibold tabular-nums text-foreground">{indiceInicio + 1}</span>–
            <span className="font-semibold tabular-nums text-foreground">{Math.min(indiceInicio + PRODUCTOS_POR_PAGINA, filtered.length)}</span> de{" "}
            <span className="font-semibold tabular-nums text-foreground">{filtered.length}</span> productos
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPagina((p) => Math.max(1, p - 1))}
              disabled={paginaActual === 1}
              aria-label="Página anterior"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" {...ICON_PROPS} /> Anterior
            </button>
            {Array.from({ length: totalPaginas }, (_, i) => i + 1)
              .filter((p) => p === 1 || p === totalPaginas || (p >= paginaActual - 1 && p <= paginaActual + 1))
              .map((p, i, arr) => (
                <span key={p} className="flex items-center">
                  {i > 0 && arr[i - 1] !== p - 1 && (
                    <span className="px-1 text-[12px] text-muted-foreground">…</span>
                  )}
                  <button
                    onClick={() => setPagina(p)}
                    aria-label={`Ir a página ${p}`}
                    className={cn(
                      "inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg border px-2 text-[12px] font-medium tabular-nums transition-colors",
                      p === paginaActual
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    {p}
                  </button>
                </span>
              ))}
            <button
              onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              disabled={paginaActual === totalPaginas}
              aria-label="Página siguiente"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-background px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              Siguiente <ChevronRight className="h-3.5 w-3.5" {...ICON_PROPS} />
            </button>
          </div>
        </div>
      )}
        </motion.div>
      )}

      {/* ─── TAB: RECOMENDACIONES (las 4 cards inteligentes) ─── */}
      {tab === "recomendaciones" && (
        <motion.div
          key="recomendaciones"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] as const }}
        >
          {(recomendaciones.reponer.length > 0 || recomendaciones.sinMinimo.length > 0 || recomendaciones.sinMovimiento.length > 0 || recomendaciones.topConsumo.length > 0) ? (
            <section className="anim-slide-up">
              <h2 className="mb-3 text-[13px] font-medium uppercase tracking-wider text-muted-foreground">
                Recomendaciones Inteligentes
              </h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* Card 1: Reponer urgentemente */}
            <motion.div
              whileHover={{ scale: 1.01 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="press-card anim-slide-up rounded-xl border border-border bg-card p-4 text-card-foreground"
              style={{ animationDelay: "0ms" }}
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" {...ICON_PROPS} />
                  <h3 className="text-[13px] font-semibold text-foreground">Reponer urgentemente</h3>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-600">
                  {recomendaciones.reponer.length}
                </span>
              </div>
              {recomendaciones.reponer.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">Todo el inventario está por encima del mínimo</p>
              ) : (
                <div className="space-y-2.5">
                  {recomendaciones.reponer.slice(0, 6).map((p) => {
                    const pct = Math.min(100, Math.max(0, (p.quantity / Math.max(p.minStock!, 1)) * 100));
                    return (
                      <div key={p.id} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[12px] font-medium text-foreground">{p.name}</span>
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{p.sku}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={cn("font-semibold tabular-nums", p.quantity === 0 ? "text-destructive" : "text-amber-600")}>
                            {fmtNum(p.quantity)} / {fmtNum(p.minStock)}
                          </span>
                          <span className="text-right text-muted-foreground">
                            {p.sugerido === 0 ? (
                              "Stock suficiente p/ 14 días"
                            ) : (
                              <>Pedir: <span className="font-semibold text-foreground">{fmtNum(p.sugerido)}</span> u.</>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn("anim-draw-in h-full rounded-full", p.quantity === 0 ? "bg-destructive" : "bg-amber-500")}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {recomendaciones.reponer.length > 6 && (
                    <p className="text-[11px] text-muted-foreground">+{recomendaciones.reponer.length - 6} más</p>
                  )}
                  <div className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                    Total: <span className="font-semibold text-foreground">{recomendaciones.reponer.length}</span> productos, ~
                    <span className="font-semibold tabular-nums text-foreground">{fmtNum(recomendaciones.reponer.reduce((s, p) => s + p.sugerido, 0))}</span> u. a pedir
                  </div>
                </div>
              )}
            </motion.div>

            {/* Card 2: Sin mínimo configurado */}
            {recomendaciones.sinMinimo.length > 0 && (
              <motion.div
                whileHover={{ scale: 1.01 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="press-card anim-slide-up rounded-xl border border-border bg-card p-4 text-card-foreground"
                style={{ animationDelay: "80ms" }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Settings className="h-4 w-4 text-muted-foreground" {...ICON_PROPS} />
                    <h3 className="text-[13px] font-semibold text-foreground">Sin mínimo configurado</h3>
                  </div>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                    {recomendaciones.sinMinimo.length}
                  </span>
                </div>
                <p className="mb-2 text-[12px] text-muted-foreground">Configura el stock mínimo para monitorearlos</p>
                <div className="space-y-1.5">
                  {recomendaciones.sinMinimo.slice(0, 5).map((p) => (
                    <div key={p.id} className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[12px] text-foreground">{p.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {fmtNum(p.quantity)} {p.udm || "u."}
                      </span>
                    </div>
                  ))}
                  {recomendaciones.sinMinimo.length > 5 && (
                    <p className="text-[11px] text-muted-foreground">+{recomendaciones.sinMinimo.length - 5} productos más</p>
                  )}
                </div>
              </motion.div>
            )}

            {/* Card 3: Stock sin movimiento */}
            {recomendaciones.sinMovimiento.length > 0 && (
              <motion.div
                whileHover={{ scale: 1.01 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="press-card anim-slide-up rounded-xl border border-border bg-card p-4 text-card-foreground"
                style={{ animationDelay: "160ms" }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-muted-foreground" {...ICON_PROPS} />
                    <h3 className="text-[13px] font-semibold text-foreground">Stock sin movimiento</h3>
                  </div>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                    {recomendaciones.sinMovimiento.length}
                  </span>
                </div>
                <p className="mb-2 text-[12px] text-muted-foreground">Productos en stock sin despachos en 30+ días</p>
                <div className="space-y-1.5">
                  {recomendaciones.sinMovimiento.map((p) => {
                    const ultimoDespacho = despachos
                      .filter((d) => d.sku === p.sku)
                      .sort((a, b) => b.fecha - a.fecha)[0];
                    return (
                      <div key={p.id} className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] text-foreground">{p.name}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">{p.sku}</span>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="block text-[11px] tabular-nums text-muted-foreground">
                            {fmtNum(p.quantity)} {p.udm || "u."}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {ultimoDespacho ? fmtRelativo(ultimoDespacho.fecha) : "Nunca despachado"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* Card 4: Top consumo (30 días) */}
            {recomendaciones.topConsumo.length > 0 && (
              <motion.div
                whileHover={{ scale: 1.01 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="press-card anim-slide-up rounded-xl border border-border bg-card p-4 text-card-foreground"
                style={{ animationDelay: "240ms" }}
              >
                <div className="mb-3 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-muted-foreground" {...ICON_PROPS} />
                  <h3 className="text-[13px] font-semibold text-foreground">Top consumo (30 días)</h3>
                </div>
                <div className="space-y-2">
                  {recomendaciones.topConsumo.map((c, i) => {
                    const max = recomendaciones.topConsumo[0].unidades || 1;
                    const pct = Math.max(4, (c.unidades / max) * 100);
                    return (
                      <div key={c.sku} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-[12px]">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{i + 1}.</span>
                            <span className="truncate font-medium text-foreground">{c.nombre}</span>
                          </span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            {fmtNum(c.unidades)} u · {c.eventos} evt
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div className="anim-draw-in h-full rounded-full bg-foreground/60" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
              </div>
            </section>
          ) : (
            <div className="anim-fade-in rounded-lg border border-dashed border-border bg-background px-4 py-16 text-center text-[13px] text-muted-foreground">
              No hay recomendaciones activas. Todo el inventario está por encima del mínimo.
            </div>
          )}
        </motion.div>
      )}

      {/* ─── TAB: ENTRADAS (entradas recientes) ─── */}
      {tab === "entradas" && (
        <motion.div
          key="entradas"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] as const }}
        >
          {entradas.length > 0 ? (
            <section className="anim-slide-up">
              <h2 className="mb-3 text-[13px] font-medium uppercase tracking-wider text-muted-foreground">
                Entradas recientes
              </h2>
              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {entradas.slice(0, 15).map((e) => {
                  const prodActual = findProductBySku(e.sku);
                  const nombreMostrar = prodActual?.name ?? e.producto;
                  const enCatalogo = !!prodActual;
                  return (
                    <div key={e.id} className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40">
                      <span className="font-mono text-[12px] tabular-nums text-foreground">+{e.cantidad}</span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 truncate text-[13px] font-medium text-foreground">
                          {nombreMostrar}
                          {!enCatalogo && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                              <span className="h-1 w-1 rounded-full bg-muted-foreground" />
                              no en catálogo
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">{e.sku}</p>
                      </div>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {new Date(e.fecha).toLocaleDateString("es-PE")}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <div className="anim-fade-in rounded-lg border border-dashed border-border bg-background px-4 py-16 text-center text-[13px] text-muted-foreground">
              No hay entradas registradas. Ingresa materiales desde la página de Recepciones.
            </div>
          )}
        </motion.div>
      )}
      </AnimatePresence>

      {/* Dialog Añadir / Editar producto */}
      <Dialog open={prodDialogOpen} onOpenChange={setProdDialogOpen}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-lg p-0">
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle className="text-[15px] font-semibold text-foreground">
              {editingId ? "Editar producto" : "Añadir producto"}
            </DialogTitle>
            <DialogDescription className="text-[12px]">
              {editingId ? "Modifica los datos del producto del catálogo." : "Registra un nuevo producto en el catálogo del inventario."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 px-5 py-4">
            {/* SKU */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">SKU *</Label>
              <Input
                value={fSku}
                onChange={(e) => setFSku(e.target.value)}
                placeholder="Ej: 1066990"
                className="h-9 rounded-lg border-border bg-background font-mono text-[13px]"
              />
            </div>
            {/* Cantidad */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Cantidad</Label>
              <Input
                value={fQty}
                onChange={(e) => setFQty(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="0"
                inputMode="numeric"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
            {/* Nombre */}
            <div className="col-span-2">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Nombre *</Label>
              <Input
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="Ej: Router TP-Link Archer C6"
                className="h-9 rounded-lg border-border bg-background text-[13px]"
              />
            </div>
            {/* Mínimo */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Stock mínimo</Label>
              <Input
                value={fMin}
                onChange={(e) => setFMin(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="0"
                inputMode="numeric"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
            {/* Máximo (sobrecarga) */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Stock máximo (sobrecarga)</Label>
              <Input
                value={fMaxStock}
                onChange={(e) => setFMaxStock(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Ej: 200"
                inputMode="numeric"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
              <p className="mt-1 text-[10px] text-muted-foreground">Si el stock supera este valor, se marca como “Sobrecargado”.</p>
            </div>
            {/* UdM */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Unidad de medida</Label>
              <Input
                value={fUdm}
                onChange={(e) => setFUdm(e.target.value)}
                placeholder="Ej: und, caja, metro"
                className="h-9 rounded-lg border-border bg-background text-[13px]"
              />
            </div>
            {/* Precio */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Precio (S/)</Label>
              <Input
                value={fPrecio}
                onChange={(e) => setFPrecio(e.target.value.replace(/[^0-9.]/g, ""))}
                placeholder="0.00"
                inputMode="decimal"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
            {/* Categoría — selector con opciones predefinidas */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Categoría</Label>
              <Select value={fCategoria} onValueChange={(v) => setFCategoria(v)}>
                <SelectTrigger className="h-9 rounded-lg border-border bg-background text-[13px] text-foreground">
                  <SelectValue placeholder="Seleccionar…" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border bg-muted/30 px-5 py-3">
            <DialogClose asChild>
              <Button variant="outline" className="h-9 rounded-lg border-border bg-background px-4 text-[13px] font-medium text-foreground hover:bg-muted">
                Cancelar
              </Button>
            </DialogClose>
            <Button
              onClick={handleSaveProduct}
              className="h-9 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background shadow-none hover:bg-foreground/90"
            >
              <Plus className="mr-1.5 h-4 w-4" {...ICON_PROPS} />
              {editingId ? "Guardar cambios" : "Añadir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {ConfirmDialog}

    </div>
  );
}
