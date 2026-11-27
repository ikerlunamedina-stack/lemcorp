"use client";
// Catálogo de servicios por obra, en árbol (Nivel 1 › Nivel 2 › Nivel 3 › Nivel 4).
// Las OTs eligen su servicio de aquí: nada se escribe a mano en la OT.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ListTree, Loader2, Pencil, Plus, Power } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Field, PageBody, PageHeader, StatusPill, selectCorp } from "@/components/lem/corp";
import type { ServicioNodo } from "@/components/lem/servicio-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

type Nodo = ServicioNodo & { _count: { ordenes: number; hijos: number } };
const NIVEL_MAX = 4;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisar = (e: unknown) => toast({ title: "No se pudo guardar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });

export default function ServiciosPage() {
  const { usuario } = useAuth();
  const puedeEditar = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const [obras, setObras] = useState<{ id: string; nombre: string }[]>([]);
  const [obraId, setObraId] = useState("");
  const [servicios, setServicios] = useState<Nodo[] | null>(null);
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<{ modo: "nuevo"; padre: Nodo | null } | { modo: "renombrar"; nodo: Nodo } | null>(null);
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<{ empresas: { obras: { id: string; nombre: string; activo: boolean }[] }[] }>("/api/v1/estructura")
      .then((e) => {
        const lista = (e.empresas[0]?.obras ?? []).filter((o) => o.activo);
        setObras(lista);
        if (lista[0]) setObraId((v) => v || lista[0].id);
      })
      .catch(avisar);
  }, []);
  const cargar = useCallback(async () => {
    if (!obraId) return;
    try { setServicios((await api<{ servicios: Nodo[] }>(`/api/v1/servicios?obraId=${obraId}`)).servicios); } catch (e) { avisar(e); setServicios([]); }
  }, [obraId]);
  useEffect(() => { setServicios(null); void cargar(); }, [cargar]);

  const hijosDe = useMemo(() => {
    const m = new Map<string | null, Nodo[]>();
    for (const s of servicios ?? []) m.set(s.parentId, [...(m.get(s.parentId) ?? []), s]);
    for (const l of m.values()) l.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return m;
  }, [servicios]);

  const hermanos = editor ? hijosDe.get(editor.modo === "nuevo" ? editor.padre?.id ?? null : editor.nodo.parentId) ?? [] : [];
  const dup = editor && normalizarNombre(nombre)
    ? hermanos.find((s) => normalizarNombre(s.nombre) === normalizarNombre(nombre) && (editor.modo === "nuevo" || s.id !== editor.nodo.id))
    : undefined;

  const abrirNuevo = (padre: Nodo | null) => { setEditor({ modo: "nuevo", padre }); setNombre(""); };
  const guardar = async () => {
    if (!editor) return;
    setGuardando(true);
    try {
      if (editor.modo === "nuevo") {
        await api("/api/v1/servicios", { method: "POST", body: JSON.stringify({ obraId, parentId: editor.padre?.id ?? null, nombre }) });
        if (editor.padre) setCerrados((c) => { const n = new Set(c); n.delete(editor.padre!.id); return n; });
      } else {
        await api("/api/v1/servicios", { method: "PATCH", body: JSON.stringify({ id: editor.nodo.id, nombre }) });
      }
      setEditor(null);
      await cargar();
    } catch (e) { avisar(e); } finally { setGuardando(false); }
  };
  const alternar = async (s: Nodo) => {
    try { await api("/api/v1/servicios", { method: "PATCH", body: JSON.stringify({ id: s.id, activo: !s.activo }) }); await cargar(); } catch (e) { avisar(e); }
  };

  const fila = (s: Nodo): React.ReactNode => {
    const hijos = hijosDe.get(s.id) ?? [];
    const abierto = !cerrados.has(s.id);
    return (
      <li key={s.id}>
        <div className={cn("group flex items-center gap-2 border-b border-border/60 py-1.5 pr-3 hover:bg-accent/40", !s.activo && "opacity-60")} style={{ paddingLeft: `${(s.nivel - 1) * 22 + 8}px` }}>
          <button
            type="button"
            className={cn("flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-accent", !hijos.length && "invisible")}
            onClick={() => setCerrados((c) => { const n = new Set(c); if (abierto) n.add(s.id); else n.delete(s.id); return n; })}
            aria-label={abierto ? `Contraer ${s.nombre}` : `Expandir ${s.nombre}`}
          >
            {abierto ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          <span className="rounded bg-muted px-1.5 text-[10.5px] font-semibold tabular-nums text-muted-foreground">N{s.nivel}</span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.nombre}</span>
          {!s.activo && <StatusPill tone="neutral">Inactivo</StatusPill>}
          {s._count.ordenes > 0 && <span className="text-[11.5px] text-muted-foreground tabular-nums">{s._count.ordenes} OT</span>}
          {puedeEditar && (
            <span className="flex gap-0.5 opacity-70 group-hover:opacity-100">
              {s.nivel < NIVEL_MAX && <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => abrirNuevo(s)} aria-label={`Añadir subnivel a ${s.nombre}`}><Plus className="h-3.5 w-3.5" /> Subnivel</Button>}
              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setEditor({ modo: "renombrar", nodo: s }); setNombre(s.nombre); }} aria-label={`Renombrar ${s.nombre}`}><Pencil className="h-3.5 w-3.5" /></Button>
              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => alternar(s)} aria-label={s.activo ? `Desactivar ${s.nombre}` : `Activar ${s.nombre}`}><Power className="h-3.5 w-3.5" /></Button>
            </span>
          )}
        </div>
        {abierto && hijos.length > 0 && <ul>{hijos.map(fila)}</ul>}
      </li>
    );
  };

  const raices = hijosDe.get(null) ?? [];
  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={ListTree}
          title="Catálogo de servicios"
          description={`Servicios de cada obra en árbol (hasta ${NIVEL_MAX} niveles). Las OTs eligen su servicio de esta lista.`}
          actions={puedeEditar && obraId && <Button size="sm" onClick={() => abrirNuevo(null)}><Plus className="h-4 w-4" /> Servicio de nivel 1</Button>}
        />
        <div className="mb-3 max-w-sm">
          <Field label="Obra / Proyecto">
            <select className={selectCorp} value={obraId} onChange={(e) => setObraId(e.target.value)}>
              {obras.length === 0 && <option value="">Sin obras</option>}
              {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </select>
          </Field>
        </div>
        <section className="rounded-lg border border-border bg-card">
          {servicios === null ? (
            <p className="flex items-center justify-center gap-2 py-12 text-[12.5px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>
          ) : raices.length === 0 ? (
            <p className="py-12 text-center text-[12.5px] text-muted-foreground">
              Esta obra aún no tiene servicios.{puedeEditar && <> Pulsa <strong className="text-foreground">Servicio de nivel 1</strong> (por ejemplo: Instalación, Mantenimiento, Avería).</>}
            </p>
          ) : <ul>{raices.map(fila)}</ul>}
        </section>
      </PageBody>

      <Dialog open={!!editor} onOpenChange={(o) => { if (!o) setEditor(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px]">
              {editor?.modo === "renombrar" ? "Renombrar servicio" : editor?.padre ? `Nuevo subnivel de «${editor.padre.nombre}»` : "Nuevo servicio de nivel 1"}
            </DialogTitle>
          </DialogHeader>
          <Field label="Nombre *"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && nombre.trim() && !dup) void guardar(); }} className="h-9" autoFocus /></Field>
          {dup && <p className="text-[12px] text-warn">Ya existe «{dup.nombre}» en este nivel.</p>}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setEditor(null)}>Cancelar</Button>
            <Button size="sm" disabled={!nombre.trim() || !!dup || guardando} onClick={guardar}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
