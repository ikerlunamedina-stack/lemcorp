"use client";

import { useMemo, useState } from "react";
import {
  Package, Plus, Pencil, Trash2, Search, Boxes,
} from "lucide-react";
import { useStore } from "@/lib/store";
import { fmtNum } from "@/lib/num";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose,
} from "@/components/ui/dialog";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/lem/use-confirm";

const ICON_PROPS = { strokeWidth: 1.5 } as const;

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

export function CatalogoView() {
  const { confirm, ConfirmDialog } = useConfirm();
  const products = useStore((s) => s.products);
  const findProductBySku = useStore((s) => s.findProductBySku);
  const addProduct = useStore((s) => s.addProduct);
  const updateProduct = useStore((s) => s.updateProduct);
  const deleteProduct = useStore((s) => s.deleteProduct);
  const { toast } = useToast();

  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("todas");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Campos del formulario — TODOS obligatorios
  const [fSku, setFSku] = useState("");
  const [fName, setFName] = useState("");
  const [fCategoria, setFCategoria] = useState("");
  const [fUdm, setFUdm] = useState("");
  const [fMin, setFMin] = useState("");
  const [fStockBajo, setFStockBajo] = useState("");
  const [fMax, setFMaxStock] = useState("");
  const [fPrecio, setFPrecio] = useState("");

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return [...products]
      .sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true }))
      .filter((p) => {
        if (q && !(p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))) return false;
        if (catFilter !== "todas" && p.categoria !== catFilter) return false;
        return true;
      });
  }, [products, query, catFilter]);

  const openCreate = () => {
    setEditingId(null);
    setFSku(""); setFName(""); setFCategoria(""); setFUdm(""); setFMin(""); setFStockBajo(""); setFMaxStock(""); setFPrecio("");
    setDialogOpen(true);
  };

  const openEdit = (p: typeof products[number]) => {
    setEditingId(p.id);
    setFSku(p.sku);
    setFName(p.name);
    setFCategoria(p.categoria ?? "");
    setFUdm(p.udm ?? "");
    setFMin(p.minStock ? String(p.minStock) : "");
    setFStockBajo(p.stockBajo ? String(p.stockBajo) : "");
    setFMaxStock(p.maxStock ? String(p.maxStock) : "");
    setFPrecio(p.precio ? String(p.precio) : "");
    setDialogOpen(true);
  };

  // Validar que TODOS los campos estén llenos
  const allFilled = fSku.trim() && fName.trim() && fCategoria && fUdm.trim() && fMin && fStockBajo && fMax && fPrecio;

  const handleSave = () => {
    const sku = fSku.trim();
    const name = fName.trim();
    if (!sku || !name || !fCategoria || !fUdm.trim() || !fMin || !fStockBajo || !fMax || !fPrecio) {
      toast({ title: "Faltan datos", description: "Todos los campos son obligatorios", variant: "destructive" });
      return;
    }
    const min = parseInt(fMin, 10) || 0;
    const stockBajo = parseInt(fStockBajo, 10) || 0;
    const maxStock = parseInt(fMax, 10) || 0;
    const udm = fUdm.trim();
    const precio = parseFloat(fPrecio) || 0;
    const categoria = fCategoria;

    if (!editingId) {
      const existente = findProductBySku(sku);
      if (existente) {
        toast({ title: "SKU duplicado", description: `Ya existe "${existente.name}" con ese SKU`, variant: "destructive" });
        return;
      }
      const id = addProduct(sku, name, 0, min, udm, precio, categoria, maxStock, stockBajo);
      if (id) {
        toast({ title: "Producto añadido al catálogo", description: `${sku} · ${name} · ${categoria}` });
        setDialogOpen(false);
      }
    } else {
      updateProduct(editingId, { sku, name, minStock: min, stockBajo, maxStock, udm, precio, categoria });
      toast({ title: "Producto actualizado", description: `${sku} · ${name}` });
      setDialogOpen(false);
    }
  };

  const handleDelete = async (p: typeof products[number]) => {
    const ok = await confirm({
      title: "Eliminar producto del catálogo",
      description: `¿Eliminar "${p.name}" (${p.sku})?`,
      details: `Categoría: ${p.categoria ?? "—"}\nStock actual: ${p.quantity} unidades\n\nEsto quita el producto del catálogo. El historial de despachos y recepciones se conserva.`,
      critical: p.quantity > 0,
    });
    if (ok) {
      deleteProduct(p.id);
      toast({ title: "Producto eliminado", description: `${p.sku} · ${p.name}` });
    }
  };

  return (
    <div className="anim-fade-in px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Header */}
      <div className="anim-slide-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Sistema</p>
          <h1 className="text-[28px] font-semibold tracking-tight text-foreground">Catálogo de productos</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Define los productos del almacén. El stock se gestiona por Recepciones y Despachos — no se edita aquí.
          </p>
        </div>
        <Button
          onClick={openCreate}
          className="h-9 rounded-lg bg-foreground text-[13px] font-medium text-background shadow-none hover:bg-foreground/90"
        >
          <Plus className="mr-1.5 h-4 w-4" {...ICON_PROPS} /> Añadir producto
        </Button>
      </div>

      {/* Toolbar */}
      <div className="anim-slide-up mt-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" {...ICON_PROPS} />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar SKU o nombre…"
            className="h-9 w-64 rounded-lg border-border bg-background pl-8 text-[13px]"
          />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="h-9 w-40 rounded-lg border-border bg-background text-[13px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas las categorías</SelectItem>
            {CATEGORIAS.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="ml-auto text-[11px] text-muted-foreground">
          {filtered.length} producto(s) en el catálogo
        </span>
      </div>

      {/* Tabla */}
      {filtered.length === 0 ? (
        <div className="anim-fade-in mt-6 rounded-lg border border-dashed border-border bg-background px-4 py-16 text-center">
          <Boxes className="mx-auto h-10 w-10 text-muted-foreground/40" {...ICON_PROPS} />
          <p className="mt-3 text-[13px] font-medium text-foreground">
            {products.length === 0 ? "El catálogo está vacío" : "Sin coincidencias"}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {products.length === 0
              ? "Añade tus productos para empezar. El stock entra por Recepciones."
              : "Cambia la búsqueda o el filtro"}
          </p>
        </div>
      ) : (
        <div className="anim-slide-up mt-4 overflow-x-auto scroll-thin rounded-lg border border-border bg-background">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">SKU</th>
                <th className="px-4 py-2.5 font-medium">Producto</th>
                <th className="px-4 py-2.5 text-right font-medium">Stock</th>
                <th className="px-4 py-2.5 font-medium">Categoría</th>
                <th className="px-4 py-2.5 font-medium">UdM</th>
                <th className="px-4 py-2.5 text-right font-medium">Bajo</th>
                <th className="px-4 py-2.5 text-right font-medium">Mín</th>
                <th className="px-4 py-2.5 text-right font-medium">Máx</th>
                <th className="px-4 py-2.5 text-right font-medium">Precio</th>
                <th className="px-2 py-2.5 text-right font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p) => (
                <tr key={p.id} className="group transition-colors hover:bg-muted/50">
                  <td className="px-4 py-3">
                    <span className="font-mono text-[12px] text-foreground">{p.sku}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-medium text-foreground">{p.name}</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className={cn(
                      "inline-flex items-center gap-1.5 tabular-nums font-medium",
                      p.quantity === 0 ? "text-destructive" : "text-foreground"
                    )}>
                      {p.quantity === 0 && <span className="h-1.5 w-1.5 rounded-full bg-destructive" />}
                      {fmtNum(p.quantity)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[12px] text-muted-foreground">{p.categoria ?? "—"}</td>
                  <td className="px-4 py-3 text-[12px] text-muted-foreground">{p.udm ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{p.stockBajo ? fmtNum(p.stockBajo) : "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{p.minStock ? fmtNum(p.minStock) : "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{p.maxStock ? fmtNum(p.maxStock) : "—"}</td>
                  <td className="px-4 py-3 text-right text-[12px] tabular-nums text-muted-foreground">
                    {p.precio ? `S/ ${p.precio.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                  </td>
                  <td className="px-2 py-3 text-right">
                    <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        onClick={() => openEdit(p)}
                        title="Editar"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" {...ICON_PROPS} />
                      </button>
                      <button
                        onClick={() => handleDelete(p)}
                        title="Eliminar"
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" {...ICON_PROPS} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Dialog Añadir / Editar producto — TODOS los campos obligatorios */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg gap-0 overflow-hidden rounded-lg p-0">
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold">
              <Package className="h-4 w-4" {...ICON_PROPS} />
              {editingId ? "Editar producto" : "Añadir producto al catálogo"}
            </DialogTitle>
            <DialogDescription className="text-[12px]">
              Todos los campos son obligatorios. El stock se gestiona por Recepciones.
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
            {/* UdM */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Unidad de medida *</Label>
              <Input
                value={fUdm}
                onChange={(e) => setFUdm(e.target.value)}
                placeholder="Ej: und, caja, metro"
                className="h-9 rounded-lg border-border bg-background text-[13px]"
              />
            </div>
            {/* Nombre * (full width) */}
            <div className="col-span-2">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Nombre *</Label>
              <Input
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                placeholder="Ej: Router TP-Link Archer C6"
                className="h-9 rounded-lg border-border bg-background text-[13px]"
              />
            </div>
            {/* Categoría * (select) */}
            <div className="col-span-2">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Categoría *</Label>
              <Select value={fCategoria} onValueChange={setFCategoria}>
                <SelectTrigger className="h-9 rounded-lg border-border bg-background text-[13px] text-foreground">
                  <SelectValue placeholder="Seleccionar categoría…" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIAS.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {/* Bajo */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Stock bajo *</Label>
              <Input
                value={fStockBajo}
                onChange={(e) => setFStockBajo(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Ej: 30"
                inputMode="numeric"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
            {/* Mín */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Stock mínimo *</Label>
              <Input
                value={fMin}
                onChange={(e) => setFMin(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Ej: 10"
                inputMode="numeric"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
            {/* Máx */}
            <div className="col-span-1">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Stock máximo *</Label>
              <Input
                value={fMax}
                onChange={(e) => setFMaxStock(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Ej: 200"
                inputMode="numeric"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
            {/* Precio */}
            <div className="col-span-2">
              <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">Precio (S/) *</Label>
              <Input
                value={fPrecio}
                onChange={(e) => setFPrecio(e.target.value.replace(/[^0-9.]/g, ""))}
                placeholder="0.00"
                inputMode="decimal"
                className="h-9 rounded-lg border-border bg-background text-[13px] tabular-nums"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border bg-muted/30 px-5 py-3">
            <DialogClose asChild>
              <Button variant="outline" className="h-9 rounded-lg border-border bg-background px-4 text-[13px] font-medium text-foreground hover:bg-muted">
                Cancelar
              </Button>
            </DialogClose>
            <Button
              onClick={handleSave}
              disabled={!allFilled}
              className={cn(
                "h-9 rounded-lg px-4 text-[13px] font-medium shadow-none",
                allFilled
                  ? "bg-foreground text-background hover:bg-foreground/90"
                  : "cursor-not-allowed border border-border bg-muted text-muted-foreground"
              )}
            >
              <Plus className="mr-1.5 h-4 w-4" {...ICON_PROPS} />
              {editingId ? "Guardar cambios" : "Añadir al catálogo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {ConfirmDialog}
    </div>
  );
}
