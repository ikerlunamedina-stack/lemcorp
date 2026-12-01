"use client";
// Maestro de socios: clientes, proveedores y transportistas.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Handshake, Loader2, Pencil, Plus, Power } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, Field, PageBody, PageHeader, StatusPill, selectCorp, type Columna, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

type Categoria = "CLIENTE" | "PROVEEDOR" | "TRANSPORTISTA";
interface Socio {
  id: string; nombre: string; ruc: string | null; razonSocial: string | null; categoria: Categoria;
  email: string | null; telefono: string | null; activo: boolean; _count: { movimientos: number; transportes: number };
}
const CATEGORIA: Record<Categoria, { label: string; tone: Tono }> = {
  CLIENTE: { label: "Cliente", tone: "info" },
  PROVEEDOR: { label: "Proveedor externo", tone: "violet" },
  TRANSPORTISTA: { label: "Transportista", tone: "neutral" },
};
const vacio = { nombre: "", ruc: "", razonSocial: "", categoria: "PROVEEDOR" as Categoria, email: "", telefono: "" };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisar = (e: unknown) => toast({ title: "No se pudo guardar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });

export default function SociosPage() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const [socios, setSocios] = useState<Socio[] | null>(null);
  const [filtro, setFiltro] = useState<"TODOS" | Categoria>("TODOS");
  const [editando, setEditando] = useState<Socio | "nuevo" | null>(null);
  const [form, setForm] = useState(vacio);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try { setSocios((await api<{ socios: Socio[] }>("/api/v1/socios")).socios); } catch (e) { avisar(e); setSocios([]); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const abrir = (s: Socio | "nuevo") => {
    setEditando(s);
    setForm(s === "nuevo" ? vacio : { nombre: s.nombre, ruc: s.ruc ?? "", razonSocial: s.razonSocial ?? "", categoria: s.categoria, email: s.email ?? "", telefono: s.telefono ?? "" });
  };
  const dup = useMemo(() => {
    const n = normalizarNombre(form.nombre);
    return n && (socios ?? []).find((s) => normalizarNombre(s.nombre) === n && (editando === "nuevo" || s.id !== (editando as Socio | null)?.id));
  }, [form.nombre, socios, editando]);

  const guardar = async () => {
    setGuardando(true);
    try {
      if (editando === "nuevo") await api("/api/v1/socios", { method: "POST", body: JSON.stringify(form) });
      else if (editando) await api("/api/v1/socios", { method: "PATCH", body: JSON.stringify({ id: editando.id, ...form }) });
      toast({ title: editando === "nuevo" ? "Socio creado" : "Socio actualizado" });
      setEditando(null);
      await cargar();
    } catch (e) { avisar(e); } finally { setGuardando(false); }
  };

  const filas = (socios ?? []).filter((s) => filtro === "TODOS" || s.categoria === filtro);
  const columnas: Columna<Socio>[] = [
    { id: "nombre", header: "Nombre", hideable: false, sortValue: (s) => s.nombre, cell: (s) => <span className="font-medium">{s.nombre}</span> },
    { id: "ruc", header: "RUC", sortValue: (s) => s.ruc ?? "", cell: (s) => <span className="font-mono text-[12px]">{s.ruc ?? "—"}</span> },
    { id: "cat", header: "Categoría", sortValue: (s) => s.categoria, cell: (s) => <StatusPill tone={CATEGORIA[s.categoria].tone}>{CATEGORIA[s.categoria].label}</StatusPill> },
    { id: "razon", header: "Razón social", sortValue: (s) => s.razonSocial ?? "", cell: (s) => <span className="block max-w-[280px] truncate text-muted-foreground">{s.razonSocial ?? "—"}</span> },
    { id: "email", header: "Email", sortValue: (s) => s.email ?? "", cell: (s) => s.email ?? "—" },
    { id: "tel", header: "Teléfono", sortValue: (s) => s.telefono ?? "", cell: (s) => s.telefono ?? "—" },
    { id: "docs", header: "Documentos", align: "right", hidden: true, sortValue: (s) => s._count.movimientos + s._count.transportes, cell: (s) => s._count.movimientos + s._count.transportes },
    { id: "estado", header: "Estado", sortValue: (s) => (s.activo ? 0 : 1), cell: (s) => (s.activo ? <StatusPill tone="ok" dot>Activo</StatusPill> : <StatusPill tone="neutral">Inactivo</StatusPill>) },
    ...(puedeEditar ? [{
      id: "acc", header: "", hideable: false, align: "right" as const,
      cell: (s: Socio) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => abrir(s)} aria-label={`Editar ${s.nombre}`}><Pencil className="h-3.5 w-3.5" /></Button>
          <Button
            size="sm" variant="ghost" className="h-7 px-2" aria-label={s.activo ? `Desactivar ${s.nombre}` : `Activar ${s.nombre}`}
            onClick={async () => { try { await api("/api/v1/socios", { method: "PATCH", body: JSON.stringify({ id: s.id, activo: !s.activo }) }); await cargar(); } catch (e) { avisar(e); } }}
          ><Power className="h-3.5 w-3.5" /></Button>
        </div>
      ),
    }] : []),
  ];

  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={Handshake}
          title="Socios"
          description="Clientes, proveedores y transportistas. Se eligen de esta lista en recepciones, salidas y transporte."
          actions={puedeEditar && <Button size="sm" onClick={() => abrir("nuevo")}><Plus className="h-4 w-4" /> Nuevo socio</Button>}
        />
        <div className="mb-3 flex flex-wrap gap-1.5">
          {(["TODOS", "CLIENTE", "PROVEEDOR", "TRANSPORTISTA"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFiltro(f)}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium",
                filtro === f ? "border-primary/40 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent")}
            >
              {f === "TODOS" ? "Todos" : CATEGORIA[f].label}
              <span className="rounded bg-muted px-1 text-[11px] tabular-nums">{f === "TODOS" ? socios?.length ?? 0 : socios?.filter((s) => s.categoria === f).length ?? 0}</span>
            </button>
          ))}
        </div>
        <DataTable
          exportar="socios"
          columns={columnas}
          rows={filas}
          loading={socios === null}
          getRowId={(s) => s.id}
          defaultSort={{ id: "nombre", dir: "asc" }}
          search={{ placeholder: "Buscar nombre, RUC o razón social…", match: (s, q) => [s.nombre, s.ruc, s.razonSocial].some((v) => v?.toLowerCase().includes(q)) }}
          emptyMessage="Aún no hay socios"
          dense
        />
      </PageBody>

      <Dialog open={!!editando} onOpenChange={(o) => { if (!o) setEditando(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-[15px]">{editando === "nuevo" ? "Nuevo socio" : "Editar socio"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Field label="Nombre *"><Input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: CLARO" className="h-9" autoFocus /></Field>
            {dup && <p className="text-[12px] text-warn">Ya existe «{dup.nombre}».</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="RUC / DNI"><Input value={form.ruc} onChange={(e) => setForm({ ...form, ruc: e.target.value.replace(/\D/g, "") })} placeholder="11 dígitos" className="h-9 font-mono" inputMode="numeric" /></Field>
              <Field label="Categoría">
                <select className={selectCorp} value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value as Categoria })}>
                  {(Object.keys(CATEGORIA) as Categoria[]).map((c) => <option key={c} value={c}>{CATEGORIA[c].label}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Razón social"><Input value={form.razonSocial} onChange={(e) => setForm({ ...form, razonSocial: e.target.value })} className="h-9" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-9" /></Field>
              <Field label="Teléfono"><Input value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="h-9" /></Field>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button size="sm" disabled={!form.nombre.trim() || !!dup || guardando} onClick={guardar}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
