"use client";
// Fase 1 — Administración de la estructura real: Empresa → Obras → Almacenes,
// stock por almacén, técnicos y movimientos. Todo se elige de listas; los
// nombres se normalizan para que no existan duplicados ("Altas lima." = "ALTAS LIMA").
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, PageBody, PageHeader, StatusPill, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DialogoReservas } from "@/components/lem/dialogo-reservas";
import { toast } from "@/hooks/use-toast";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";
import {
  ArrowLeftRight, ArrowDownToLine, ArrowUpFromLine, Building2, Check, Loader2, Network, Pencil,
  Plus, Power, Users, Warehouse, X,
} from "lucide-react";

// ─────────── Tipos de la API ───────────
type TipoAlmacen = "PRINCIPAL" | "SECUNDARIO" | "CONTRATISTA";
type TipoMov = "ENTRADA" | "SALIDA" | "TRANSFERENCIA" | "AJUSTE";
interface Ubicacion { id: string; codigo: string; ruta: string; principal: boolean; liquidable: boolean; activo: boolean }
interface Almacen {
  id: string; nombre: string; codigo: string | null; tipo: TipoAlmacen; activo: boolean; obraId: string; padreId: string | null;
  ruc: string | null; razonSocial: string | null; _count: { equipos: number };
  ubicaciones: Ubicacion[]; persona: { id: string; nombre: string } | null;
}
interface Obra { id: string; nombre: string; activo: boolean; almacenes: Almacen[] }
interface Empresa { id: string; nombre: string; activo: boolean; obras: Obra[] }
interface Persona {
  id: string; nombre: string; tipo: string; activo: boolean; documento: string | null;
  _count: { equipos: number; movimientos: number };
  almacen: { id: string; codigo: string | null; nombre: string; activo: boolean } | null;
}
interface Producto { id: string; sku: string; nombre: string; requiereSerie: boolean; activo: boolean }
interface FilaStock {
  productoId: string; ubicacionId: string; ubicacion: string; sku: string; nombre: string; udm: string | null;
  requiereSerie: boolean; cantidad: number; equiposConSerie: number; reservado: number; disponible: number;
}

interface Movimiento {
  id: string; tipo: TipoMov; fecha: string; documento: string | null;
  almacenOrigen: { nombre: string } | null; almacenDestino: { nombre: string } | null; persona: { nombre: string } | null;
  items: { cantidad: number; series: string[]; producto: { sku: string; nombre: string } }[];
}

const TIPO_ALMACEN: Record<TipoAlmacen, string> = { PRINCIPAL: "Principal", SECUNDARIO: "Almacén", CONTRATISTA: "Contratista" };

/** Almacén de zona: no depende de otro, no es de un técnico y es fijo (o ya tiene almacenes a su cargo). */
function esZona(a: Almacen, todos: Almacen[]) {
  return !a.padreId && !a.persona && (a.tipo !== "CONTRATISTA" || todos.some((x) => x.padreId === a.id));
}
const TIPO_MOV: Record<TipoMov, { label: string; icon: typeof ArrowLeftRight; tone: string }> = {
  ENTRADA: { label: "Entrada", icon: ArrowDownToLine, tone: "text-emerald-600" },
  SALIDA: { label: "Salida", icon: ArrowUpFromLine, tone: "text-rose-600" },
  TRANSFERENCIA: { label: "Transferencia", icon: ArrowLeftRight, tone: "text-sky-600" },
  AJUSTE: { label: "Ajuste", icon: Pencil, tone: "text-amber-600" },
};

/** Qué puede hacer el usuario en esta pantalla (el servidor lo vuelve a comprobar siempre). */
interface Permisos { admin: boolean; tecnicos: boolean; operar: (almacenId: string) => boolean }
const PermCtx = createContext<Permisos>({ admin: false, tecnicos: false, operar: () => false });

const selectCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const j = await r.json().catch(() => ({ ok: false, error: "Respuesta no válida del servidor" }));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}

function avisarError(e: unknown) {
  toast({ title: "No se pudo guardar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
}

/** Aviso en vivo si el nombre que se escribe ya existe (misma forma normalizada). */
function useDuplicado(nombre: string, existentes: { nombre: string }[]) {
  return useMemo(() => {
    const n = normalizarNombre(nombre);
    return n ? existentes.find((x) => normalizarNombre(x.nombre) === n) : undefined;
  }, [nombre, existentes]);
}

// ─────────── Formulario de creación con aviso de duplicado ───────────
function CrearInline({
  placeholder, existentes, onCrear, extra, compact,
}: {
  placeholder: string;
  existentes: { nombre: string }[];
  onCrear: (nombre: string) => Promise<void>;
  extra?: React.ReactNode;
  compact?: boolean;
}) {
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const dup = useDuplicado(nombre, existentes);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || dup) return;
    setGuardando(true);
    try {
      await onCrear(nombre);
      setNombre("");
    } catch (err) {
      avisarError(err);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <form onSubmit={enviar} className="space-y-1">
      <div className="flex gap-2">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={placeholder} className={cn(compact && "h-8 text-[13px]")} />
        {extra}
        <Button type="submit" size={compact ? "sm" : "default"} disabled={!nombre.trim() || !!dup || guardando}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          <span className="hidden sm:inline">Crear</span>
        </Button>
      </div>
      {dup && <p className="text-[12px] text-amber-600">Ya existe «{dup.nombre}». No se puede crear otro con el mismo nombre.</p>}
    </form>
  );
}

// ─────────── Nombre editable (renombrar) ───────────
function NombreEditable({
  nombre, onGuardar, className, permiso = "admin",
}: { nombre: string; onGuardar: (n: string) => Promise<void>; className?: string; permiso?: "admin" | "tecnicos" }) {
  const perm = useContext(PermCtx);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(nombre);
  if (!perm[permiso]) return <span className={cn("truncate", className)}>{nombre}</span>;
  if (!editando) {
    return (
      <span className={cn("group inline-flex min-w-0 items-center gap-1.5", className)}>
        <span className="truncate">{nombre}</span>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setValor(nombre); setEditando(true); }}
          className="shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus:opacity-100"
          aria-label={`Renombrar ${nombre}`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </span>
    );
  }
  return (
    <form
      className="flex items-center gap-1"
      onClick={(e) => e.stopPropagation()}
      onSubmit={async (e) => {
        e.preventDefault();
        try { await onGuardar(valor); setEditando(false); } catch (err) { avisarError(err); }
      }}
    >
      <Input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} className="h-7 text-[13px]" />
      <Button type="submit" size="icon" variant="ghost" className="h-7 w-7" aria-label="Guardar"><Check className="h-4 w-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditando(false)} aria-label="Cancelar"><X className="h-4 w-4" /></Button>
    </form>
  );
}

/** DNI del técnico: se ve en la lista y se agrega o corrige ahí mismo (sirve para cargar SOT con solo el DNI). */
function DniEditable({ dni, onGuardar }: { dni: string | null; onGuardar: (d: string) => Promise<void> }) {
  const perm = useContext(PermCtx);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(dni ?? "");
  if (!editando) {
    if (!perm.tecnicos) return <span className="font-mono text-[12px] text-muted-foreground">{dni ?? "—"}</span>;
    return dni ? (
      <span className="group inline-flex items-center gap-1.5">
        <span className="font-mono text-[12px]">{dni}</span>
        <button
          type="button" onClick={(e) => { e.stopPropagation(); setValor(dni); setEditando(true); }}
          className="text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus:opacity-100" aria-label={`Corregir DNI ${dni}`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </span>
    ) : (
      <button type="button" onClick={(e) => { e.stopPropagation(); setValor(""); setEditando(true); }} className="text-[12px] font-medium text-primary hover:underline">
        Agregar DNI
      </button>
    );
  }
  return (
    <form
      className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}
      onSubmit={async (e) => {
        e.preventDefault();
        try { await onGuardar(valor); setEditando(false); } catch (err) { avisarError(err); }
      }}
    >
      <Input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} inputMode="numeric" maxLength={12} placeholder="8 dígitos" className="h-7 w-28 font-mono text-[12.5px]" aria-label="DNI del técnico" />
      <Button type="submit" size="icon" variant="ghost" className="h-7 w-7" aria-label="Guardar DNI"><Check className="h-4 w-4" /></Button>
      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditando(false)} aria-label="Cancelar"><X className="h-4 w-4" /></Button>
    </form>
  );
}

// ═══════════════════════════════════════════════════════════════════════
export default function EstructuraPage() {
  const { usuario } = useAuth();
  const permisos = useMemo<Permisos>(() => {
    const rol = usuario?.rol;
    return {
      admin: rol === "ADMIN",
      tecnicos: rol === "ADMIN" || rol === "SUPERVISOR",
      operar: (id: string) => rol === "ADMIN" || rol === "SUPERVISOR" || (rol === "ALMACENERO" && usuario?.almacenId === id),
    };
  }, [usuario]);
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [empresaId, setEmpresaId] = useState<string>("");
  const [almacenId, setAlmacenId] = useState<string>("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [verInactivos, setVerInactivos] = useState(false);
  const [tab, setTab] = useState("estructura");

  const cargarEstructura = useCallback(async () => {
    try {
      const { empresas } = await api<{ empresas: Empresa[] }>("/api/v1/estructura");
      setEmpresas(empresas);
      setEmpresaId((actual) => (actual && empresas.some((e) => e.id === actual) ? actual : empresas[0]?.id ?? ""));
    } catch (e) {
      avisarError(e);
      setEmpresas([]);
    }
  }, []);

  const cargarCatalogos = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const [p, pr] = await Promise.all([
        api<{ personas: Persona[] }>("/api/v1/personas"),
        api<{ productos: Producto[] }>("/api/v1/productos"),
      ]);
      setPersonas(p.personas);
      setProductos(pr.productos);
    } catch (e) {
      avisarError(e);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial desde la API
  useEffect(() => { void cargarEstructura(); }, [cargarEstructura]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- recarga al cambiar de empresa
  useEffect(() => { void cargarCatalogos(empresaId); }, [empresaId, cargarCatalogos]);

  const empresa = empresas?.find((e) => e.id === empresaId);
  const obras = useMemo(() => (empresa?.obras ?? []).filter((o) => verInactivos || o.activo), [empresa, verInactivos]);
  const todosAlmacenes = useMemo(() => (empresa?.obras ?? []).flatMap((o) => o.almacenes.map((a) => ({ ...a, obra: o }))), [empresa]);
  const almacen = todosAlmacenes.find((a) => a.id === almacenId);

  // Seleccionar por defecto el almacén del usuario (almacenero) o el principal
  useEffect(() => {
    if (!almacenId && todosAlmacenes.length) {
      const propio = usuario?.almacenId ? todosAlmacenes.find((a) => a.id === usuario.almacenId) : undefined;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- selección por defecto
      setAlmacenId((propio ?? todosAlmacenes.find((a) => a.tipo === "PRINCIPAL") ?? todosAlmacenes[0]).id);
    }
  }, [almacenId, todosAlmacenes, usuario?.almacenId]);

  const crear = async (body: object) => {
    await api("/api/v1/estructura", { method: "POST", body: JSON.stringify(body) });
    toast({ title: "Creado correctamente" });
    await cargarEstructura();
  };
  const actualizar = async (body: object) => {
    await api("/api/v1/estructura", { method: "PATCH", body: JSON.stringify(body) });
    await cargarEstructura();
  };

  return (
    <AppShell>
      <PermCtx.Provider value={permisos}>
      <PageBody>
        <PageHeader
          icon={Network}
          title="Proyectos y almacenes"
          description="Proyecto → almacenes de zona → almacén de cada técnico o cuadrilla, con su stock"
          actions={empresa && (
            <span className="flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12px] text-muted-foreground">
              <Building2 className="h-3.5 w-3.5" /> {empresa.nombre}
            </span>
          )}
        />

        {empresas === null ? (
          <EsqueletoLista filas={6} />
        ) : empresas.length === 0 ? (
          <div className="max-w-md rounded-2xl bg-card p-5 text-[13px] text-muted-foreground shadow-sm">
            No se encontró la empresa de tu usuario.
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="estructura"><Warehouse className="h-4 w-4" /> Estructura y stock</TabsTrigger>
              <TabsTrigger value="personas"><Users className="h-4 w-4" /> Técnicos ({personas.filter((p) => p.activo).length})</TabsTrigger>
            </TabsList>

            <TabsContent value="estructura">
              <div className="grid gap-4 lg:grid-cols-[minmax(300px,380px)_1fr]">
                {/* ── Columna izquierda: obras y almacenes ── */}
                <div className="space-y-3">
                  {permisos.admin && (
                    <div className="rounded-2xl bg-card p-4 shadow-sm">
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Nuevo proyecto</p>
                      <CrearInline
                        placeholder="Ej: ALTAS LIMA"
                        existentes={empresa?.obras ?? []}
                        onCrear={(nombre) => crear({ tipo: "obra", nombre })}
                      />
                    </div>
                  )}

                  <label className="flex items-center gap-2 px-1 text-[12px] text-muted-foreground">
                    <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} />
                    Mostrar desactivados
                  </label>

                  {obras.length === 0 && <p className="px-1 text-[13px] text-muted-foreground">Esta empresa aún no tiene proyectos.</p>}

                  {obras.map((obra) => (
                    <ObraCard
                      key={obra.id}
                      obra={obra}
                      verInactivos={verInactivos}
                      almacenSeleccionado={almacenId}
                      onSeleccionar={setAlmacenId}
                      onCrearAlmacen={(datos) => crear({ tipo: "almacen", obraId: obra.id, ...datos })}
                      onActualizar={actualizar}
                    />
                  ))}
                </div>

                {/* ── Columna derecha: almacén seleccionado ── */}
                <div className="min-w-0">
                  {almacen ? (
                    <PanelAlmacen
                      key={almacen.id}
                      empresaId={empresaId}
                      almacen={almacen}
                      obraNombre={almacen.obra.nombre}
                      almacenes={todosAlmacenes.filter((a) => a.activo && a.obra.activo)}
                      personas={personas.filter((p) => p.activo)}
                      productos={productos.filter((p) => p.activo)}
                      onCambio={cargarEstructura}
                    />
                  ) : (
                    <div className="rounded-2xl bg-card p-6 text-[13px] text-muted-foreground shadow-sm">Selecciona o crea un almacén para ver su stock.</div>
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="personas">
              <PanelPersonas
                personas={personas}
                obras={empresa?.obras ?? []}
                onCambio={async () => { await cargarCatalogos(empresaId); await cargarEstructura(); }}
                onIrAlmacen={(id) => { setAlmacenId(id); setTab("estructura"); }}
              />
            </TabsContent>
          </Tabs>
        )}
      </PageBody>
      </PermCtx.Provider>
    </AppShell>
  );
}

// ─────────── Tarjeta de proyecto: zonas → almacenes de técnicos / cuadrillas ───────────
function ObraCard({
  obra, verInactivos, almacenSeleccionado, onSeleccionar, onCrearAlmacen, onActualizar,
}: {
  obra: Obra;
  verInactivos: boolean;
  almacenSeleccionado: string;
  onSeleccionar: (id: string) => void;
  onCrearAlmacen: (datos: DatosAlmacen) => Promise<void>;
  onActualizar: (body: object) => Promise<void>;
}) {
  const perm = useContext(PermCtx);
  const [cerradas, setCerradas] = useState<Set<string>>(new Set());
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const almacenes = obra.almacenes.filter((a) => verInactivos || a.activo);
  const zonas = almacenes.filter((a) => esZona(a, obra.almacenes));
  const deZona = (id: string) => almacenes.filter((a) => a.padreId === id);
  const sinZona = almacenes.filter((a) => !a.padreId && !zonas.includes(a));

  const fila = (a: Almacen, sangria = false) => (
    <li key={a.id}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSeleccionar(a.id)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSeleccionar(a.id); } }}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors",
          sangria && "pl-6",
          almacenSeleccionado === a.id ? "bg-primary/12 text-foreground" : "hover:bg-accent/60",
          !a.activo && "opacity-50",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="w-[54px] shrink-0 font-mono text-[11px] font-semibold text-muted-foreground">{a.codigo ?? "—"}</span>
          <NombreEditable nombre={a.persona?.nombre ?? a.nombre} onGuardar={(nombre) => onActualizar({ tipo: "almacen", id: a.id, nombre })} />
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {perm.admin && (
            <button
              type="button"
              title={a.activo ? "Desactivar almacén" : "Activar almacén"}
              aria-label={a.activo ? `Desactivar ${a.nombre}` : `Activar ${a.nombre}`}
              onClick={(e) => { e.stopPropagation(); onActualizar({ tipo: "almacen", id: a.id, activo: !a.activo }).catch(avisarError); }}
              className="text-muted-foreground hover:text-foreground"
            >
              <Power className="h-3.5 w-3.5" />
            </button>
          )}
        </span>
      </div>
    </li>
  );

  const grupo = (clave: string, titulo: React.ReactNode, hijos: Almacen[]) => {
    const abierto = !cerradas.has(clave) || hijos.some((h) => h.id === almacenSeleccionado);
    const q = normalizarNombre(filtros[clave] ?? "");
    const visibles = hijos.filter((a) => !q || normalizarNombre(`${a.codigo ?? ""} ${a.nombre}`).includes(q));
    return (
      <div className="ml-2 border-l border-border pl-1">
        <button
          type="button"
          onClick={() => setCerradas((c) => { const n = new Set(c); if (abierto) n.add(clave); else n.delete(clave); return n; })}
          className="flex w-full items-center justify-between px-2 py-1 text-[11.5px] font-semibold text-muted-foreground hover:text-foreground"
          aria-expanded={abierto}
        >
          <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {titulo}</span>
          <span className="flex items-center gap-1.5"><span className="rounded bg-muted px-1.5 tabular-nums">{hijos.length}</span>{abierto ? "▾" : "▸"}</span>
        </button>
        {abierto && (
          <>
            {hijos.length > 6 && (
              <Input value={filtros[clave] ?? ""} onChange={(e) => setFiltros((f) => ({ ...f, [clave]: e.target.value }))} placeholder="Buscar técnico o código…" className="mb-1 ml-2 h-7 w-[calc(100%-0.5rem)] text-[12px]" />
            )}
            <ul className="max-h-[320px] space-y-0.5 overflow-y-auto scroll-thin">
              {visibles.map((a) => fila(a, true))}
              {visibles.length === 0 && <li className="px-6 py-1.5 text-[12px] text-muted-foreground">{hijos.length ? "Sin resultados" : "Sin técnicos asignados"}</li>}
            </ul>
          </>
        )}
      </div>
    );
  };

  return (
    <div className={cn("rounded-2xl bg-card p-4 shadow-sm", !obra.activo && "opacity-60")}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Proyecto</p>
          <NombreEditable
            nombre={obra.nombre}
            className="text-[15px] font-semibold"
            onGuardar={(nombre) => onActualizar({ tipo: "obra", id: obra.id, nombre })}
          />
        </div>
        {perm.admin && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 shrink-0 text-[12px] text-muted-foreground"
            onClick={() => onActualizar({ tipo: "obra", id: obra.id, activo: !obra.activo }).catch(avisarError)}
          >
            <Power className="h-3.5 w-3.5" /> {obra.activo ? "Desactivar" : "Activar"}
          </Button>
        )}
      </div>

      <div className="mb-3 space-y-2">
        {almacenes.length === 0 && <p className="text-[13px] text-muted-foreground">Sin almacenes todavía.</p>}
        {zonas.map((z) => (
          <div key={z.id}>
            <ul>{fila(z)}</ul>
            {grupo(z.id, "Técnicos / cuadrillas", deZona(z.id))}
          </div>
        ))}
        {sinZona.length > 0 && grupo("sin-zona", "Sin almacén de zona", sinZona)}
      </div>

      {obra.activo && perm.admin && (
        <NuevoAlmacenForm existentes={obra.almacenes} zonas={zonas.filter((z) => z.activo)} onCrear={onCrearAlmacen} />
      )}
    </div>
  );
}

// ─────────── Alta de almacén (nombre, código, tipo y datos de contrata) ───────────
interface DatosAlmacen { nombre: string; tipoAlmacen: TipoAlmacen; codigo?: string; ruc?: string; razonSocial?: string; padreId?: string }

function NuevoAlmacenForm({ existentes, zonas, onCrear }: { existentes: Almacen[]; zonas: Almacen[]; onCrear: (d: DatosAlmacen) => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState("");
  const [tipo, setTipo] = useState<TipoAlmacen>("SECUNDARIO");
  const [ruc, setRuc] = useState("");
  const [razon, setRazon] = useState("");
  const [padreId, setPadreId] = useState("");
  const [guardando, setGuardando] = useState(false);
  const dup = useDuplicado(nombre, existentes);
  const codigoNorm = normalizarNombre(codigo).replace(/\s+/g, "").slice(0, 12);
  const codigoDup = codigoNorm && existentes.some((a) => a.codigo === codigoNorm);

  if (!abierto) {
    return (
      <Button size="sm" variant="outline" className="h-8 w-full text-[12.5px]" onClick={() => setAbierto(true)}>
        <Plus className="h-3.5 w-3.5" /> Nuevo almacén
      </Button>
    );
  }
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || dup || codigoDup) return;
    setGuardando(true);
    try {
      await onCrear({ nombre, tipoAlmacen: tipo, codigo: codigoNorm || undefined, ruc: ruc || undefined, razonSocial: razon || undefined, padreId: padreId || undefined });
      setNombre(""); setCodigo(""); setRuc(""); setRazon(""); setPadreId(""); setAbierto(false);
    } catch (err) {
      avisarError(err);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <form onSubmit={enviar} className="space-y-2 rounded-md border border-border p-2.5">
      <p className="text-[11.5px] font-semibold text-muted-foreground">Nuevo almacén</p>
      <div className="grid grid-cols-[1fr_92px] gap-2">
        <Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre (ej: ALMACEN NORTE)" className="h-8 text-[12.5px]" autoFocus />
        <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código" className="h-8 font-mono text-[12px] uppercase" aria-label="Código del almacén" />
      </div>
      <select className={cn(selectCls, "h-8 text-[12.5px]")} value={tipo} onChange={(e) => setTipo(e.target.value as TipoAlmacen)} aria-label="Tipo de almacén">
        {(Object.keys(TIPO_ALMACEN) as TipoAlmacen[]).map((t) => <option key={t} value={t}>{TIPO_ALMACEN[t]}</option>)}
      </select>
      {zonas.length > 0 && (
        <select className={cn(selectCls, "h-8 text-[12.5px]")} value={padreId} onChange={(e) => setPadreId(e.target.value)} aria-label="Almacén de zona del que depende">
          <option value="">Es un almacén de zona (no depende de otro)</option>
          {zonas.map((z) => <option key={z.id} value={z.id}>Depende de {z.nombre}</option>)}
        </select>
      )}
      {tipo === "CONTRATISTA" && (
        <div className="grid grid-cols-[110px_1fr] gap-2">
          <Input value={ruc} onChange={(e) => setRuc(e.target.value)} placeholder="RUC / DNI" className="h-8 text-[12.5px]" />
          <Input value={razon} onChange={(e) => setRazon(e.target.value)} placeholder="Razón social" className="h-8 text-[12.5px]" />
        </div>
      )}
      {dup && <p className="text-[11.5px] text-warn">Ya existe «{dup.nombre}» en esta obra.</p>}
      {codigoDup && <p className="text-[11.5px] text-warn">El código {codigoNorm} ya está en uso.</p>}
      <p className="text-[11px] text-muted-foreground">Sin código se genera uno. Se crean sus ubicaciones STOCK, AVERIADOS y BACKLOG.</p>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setAbierto(false)}>Cancelar</Button>
        <Button type="submit" size="sm" className="h-7" disabled={!nombre.trim() || !!dup || !!codigoDup || guardando}>
          {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Crear
        </Button>
      </div>
    </form>
  );
}

// ─────────── Almacén de zona del que depende (editable por el admin) ───────────
function ZonaDelAlmacen({ almacen, almacenes, onCambio }: { almacen: Almacen; almacenes: (Almacen & { obra: Obra })[]; onCambio: () => Promise<void> }) {
  const perm = useContext(PermCtx);
  const delProyecto = almacenes.filter((a) => a.obraId === almacen.obraId);
  const aCargo = delProyecto.filter((a) => a.padreId === almacen.id).length;
  if (aCargo > 0 || (esZona(almacen, delProyecto) && !almacen.padreId && almacen.tipo !== "CONTRATISTA")) {
    return <p className="text-[12px] text-muted-foreground">Almacén de zona · {aCargo} técnico(s) / cuadrilla(s) a su cargo</p>;
  }
  const zonas = delProyecto.filter((a) => a.id !== almacen.id && esZona(a, delProyecto));
  const actual = delProyecto.find((a) => a.id === almacen.padreId);
  if (!perm.admin) return actual ? <p className="text-[12px] text-muted-foreground">Depende de <span className="text-foreground">{actual.nombre}</span></p> : null;
  return (
    <label className="mt-1 flex items-center gap-2 text-[12px] text-muted-foreground">
      Depende de
      <select
        className={cn(selectCls, "h-7 w-auto min-w-[180px] text-[12px]")}
        value={almacen.padreId ?? ""}
        onChange={async (e) => {
          try {
            await api("/api/v1/estructura", { method: "PATCH", body: JSON.stringify({ tipo: "almacen", id: almacen.id, padreId: e.target.value || null }) });
            toast({ title: "Almacén de zona actualizado" });
            await onCambio();
          } catch (err) { avisarError(err); }
        }}
        aria-label="Almacén de zona del que depende"
      >
        <option value="">— Sin almacén de zona —</option>
        {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
      </select>
    </label>
  );
}

// ─────────── Panel del almacén: stock + nuevo movimiento + historial ───────────
function PanelAlmacen({
  empresaId, almacen, obraNombre, almacenes, personas, productos, onCambio,
}: {
  empresaId: string;
  almacen: Almacen;
  obraNombre: string;
  almacenes: (Almacen & { obra: Obra })[];
  personas: Persona[];
  productos: Producto[];
  onCambio: () => Promise<void>;
}) {
  const perm = useContext(PermCtx);
  const [stock, setStock] = useState<FilaStock[] | null>(null);
  const [movs, setMovs] = useState<Movimiento[]>([]);

  const cargar = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([
        api<{ stock: FilaStock[] }>(`/api/v1/stock?almacenId=${almacen.id}`),
        api<{ movimientos: Movimiento[] }>(`/api/v1/movimientos?empresaId=${empresaId}&almacenId=${almacen.id}&limite=15`),
      ]);
      setStock(s.stock);
      setMovs(m.movimientos);
    } catch (e) {
      avisarError(e);
    }
  }, [almacen.id, empresaId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- carga del almacén seleccionado
  useEffect(() => { void cargar(); }, [cargar]);

  const [ubicFiltro, setUbicFiltro] = useState<string>("TODAS");
  const [verReservas, setVerReservas] = useState<FilaStock | null>(null);
  const [nuevaUbic, setNuevaUbic] = useState("");
  const ubicaciones = almacen.ubicaciones.filter((u) => u.activo);
  const principal = ubicaciones.find((u) => u.principal);
  const totalPorUbic = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of stock ?? []) m.set(s.ubicacionId, (m.get(s.ubicacionId) ?? 0) + s.cantidad);
    return m;
  }, [stock]);
  const filasStock = (stock ?? []).filter((s) => ubicFiltro === "TODAS" || s.ubicacionId === ubicFiltro);
  const total = (stock ?? []).reduce((acc, s) => acc + s.cantidad, 0);
  const totalReservado = (stock ?? []).reduce((acc, s) => acc + s.reservado, 0);

  const crearUbic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaUbic.trim()) return;
    try {
      await api("/api/v1/estructura", { method: "POST", body: JSON.stringify({ tipo: "ubicacion", almacenId: almacen.id, codigo: nuevaUbic }) });
      toast({ title: "Ubicación creada" });
      setNuevaUbic("");
      await onCambio();
    } catch (err) { avisarError(err); }
  };

  const columnasStock: Columna<FilaStock>[] = [
    { id: "ubic", header: "Ubicación", sortValue: (s) => s.ubicacion, cell: (s) => <span className="font-mono text-[11.5px] font-semibold">{s.ubicacion}</span> },
    { id: "sku", header: "SKU", sortValue: (s) => s.sku, cell: (s) => <span className="font-mono text-[12px] text-muted-foreground">{s.sku}</span> },
    { id: "producto", header: "Producto", hideable: false, sortValue: (s) => s.nombre, cell: (s) => <span className="font-medium">{s.nombre}</span> },
    {
      id: "tipo", header: "Rastreo", sortValue: (s) => (s.requiereSerie ? 0 : 1),
      cell: (s) => s.requiereSerie ? <StatusPill tone="violet">Por serie</StatusPill> : <StatusPill tone="neutral">Sin rastreo</StatusPill>,
    },
    { id: "udm", header: "UdM", hidden: true, sortValue: (s) => s.udm ?? "", cell: (s) => <span className="text-muted-foreground">{s.udm ?? "—"}</span> },
    {
      id: "cantidad", header: "Físico", align: "right", sortValue: (s) => s.cantidad,
      cell: (s) => <span className={cn("tabular-nums", s.cantidad === 0 && "text-muted-foreground")}>{s.cantidad.toLocaleString("es-PE")}</span>,
    },
    {
      id: "reservado", header: "Reservado", align: "right", sortValue: (s) => s.reservado,
      cell: (s) => s.reservado > 0
        ? <button type="button" onClick={(e) => { e.stopPropagation(); setVerReservas(s); }} className="font-semibold tabular-nums text-warn underline-offset-2 hover:underline" title="Ver documentos que lo reservan">{s.reservado.toLocaleString("es-PE")}</button>
        : <span className="tabular-nums text-muted-foreground">0</span>,
    },
    {
      id: "disponible", header: "Disponible", align: "right", sortValue: (s) => s.disponible,
      cell: (s) => <span className={cn("font-semibold tabular-nums", s.disponible > 0 ? "text-ok" : "text-muted-foreground")}>{s.disponible.toLocaleString("es-PE")}</span>,
    },
    {
      id: "series", header: "Trazab.", align: "right", sortValue: (s) => s.equiposConSerie,
      cell: (s) => !s.requiereSerie ? <span className="text-muted-foreground">—</span>
        : <StatusPill tone={s.equiposConSerie === s.cantidad ? "ok" : "warn"}>{s.equiposConSerie === s.cantidad ? "✓ " : ""}{s.equiposConSerie}/{s.cantidad}</StatusPill>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{obraNombre} · {TIPO_ALMACEN[almacen.tipo]}</p>
          <h2 className="flex items-center gap-2 truncate text-[16px] font-semibold">
            {almacen.codigo && <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px]">{almacen.codigo}</span>}
            <span className="truncate">{almacen.nombre}</span>
          </h2>
          {(almacen.ruc || almacen.persona) && (
            <p className="text-[12px] text-muted-foreground">
              {almacen.persona && <>Técnico: <span className="text-foreground">{almacen.persona.nombre}</span></>}
              {almacen.ruc && <> · RUC/DNI {almacen.ruc}</>}
            </p>
          )}
          <ZonaDelAlmacen almacen={almacen} almacenes={almacenes} onCambio={onCambio} />
        </div>
        <p className="text-[12px] text-muted-foreground tabular-nums">
          {total.toLocaleString("es-PE")} unidades físicas{totalReservado > 0 && <> · <span className="text-warn">{totalReservado.toLocaleString("es-PE")} reservadas</span></>} · {(stock ?? []).filter((s) => s.cantidad > 0).length} líneas con stock
        </p>
      </div>

      {/* Ubicaciones del almacén */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[{ id: "TODAS", ruta: "Todas", liquidable: false }, ...ubicaciones].map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => setUbicFiltro(u.id)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[11.5px] transition-colors",
              ubicFiltro === u.id ? "border-primary/40 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {u.ruta}
            {u.liquidable && <span className="font-sans text-[10px] text-chart-4">liquidable</span>}
            <span className="rounded bg-muted px-1 font-sans tabular-nums">{u.id === "TODAS" ? total : totalPorUbic.get(u.id) ?? 0}</span>
          </button>
        ))}
        {perm.admin && (
          <form onSubmit={crearUbic} className="flex items-center gap-1">
            <Input value={nuevaUbic} onChange={(e) => setNuevaUbic(e.target.value)} placeholder="+ Ubicación" className="h-7 w-28 font-mono text-[11.5px] uppercase" aria-label="Nueva ubicación" />
            {nuevaUbic.trim() && <Button type="submit" size="sm" className="h-7 px-2"><Plus className="h-3.5 w-3.5" /></Button>}
          </form>
        )}
      </div>

      <DataTable
        columns={columnasStock}
        rows={filasStock}
        loading={stock === null}
        getRowId={(s) => `${s.ubicacionId}|${s.productoId}`}
        defaultSort={{ id: "producto", dir: "asc" }}
        search={{ placeholder: "Buscar SKU o producto…", match: (s, q) => normalizarNombre(`${s.sku} ${s.nombre}`).includes(normalizarNombre(q)) }}
        emptyMessage="Este almacén aún no tiene stock. Registra una entrada o una transferencia."
        dense
      />

      {perm.operar(almacen.id) ? (
        <NuevoMovimiento
          empresaId={empresaId}
          almacen={almacen}
          almacenes={almacenes}
          personas={personas}
          productos={productos}
          stock={(stock ?? []).filter((s) => s.ubicacionId === principal?.id)}
          onHecho={async () => { await cargar(); await onCambio(); }}
        />
      ) : (
        <div className="rounded-2xl bg-card p-4 text-[13px] text-muted-foreground shadow-sm">
          Solo lectura: tu rol no permite registrar movimientos en este almacén.
        </div>
      )}

      <div className="rounded-2xl bg-card p-4 shadow-sm">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Últimos movimientos</p>
        {movs.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Sin movimientos.</p>
        ) : (
          <ul className="divide-y divide-border/50">
            {movs.map((m) => {
              const meta = TIPO_MOV[m.tipo];
              const Icon = meta.icon;
              const desde = m.almacenOrigen?.nombre;
              const hacia = m.almacenDestino?.nombre ?? m.persona?.nombre;
              return (
                <li key={m.id} className="flex items-start gap-3 py-2 text-[13px]">
                  <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", meta.tone)} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <span className="font-medium">{meta.label}</span>
                      <span className="text-muted-foreground"> · {[desde, hacia].filter(Boolean).join(" → ")}</span>
                    </p>
                    <p className="truncate text-[12px] text-muted-foreground">
                      {m.items.map((i) => `${i.cantidad} × ${i.producto.nombre}`).join(", ")}
                    </p>
                  </div>
                  <time className="shrink-0 text-[11px] text-muted-foreground">
                    {new Date(m.fecha).toLocaleDateString("es-PE", { day: "2-digit", month: "short" })}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {verReservas && <DialogoReservas fila={verReservas} onCerrar={() => setVerReservas(null)} />}
    </div>
  );
}

// ─────────── Formulario de movimiento (todo por selección) ───────────
function NuevoMovimiento({
  empresaId, almacen, almacenes, personas, productos, stock, onHecho,
}: {
  empresaId: string;
  almacen: Almacen;
  almacenes: (Almacen & { obra: Obra })[];
  personas: Persona[];
  productos: Producto[];
  stock: FilaStock[];
  onHecho: () => Promise<void>;
}) {
  const [tipo, setTipo] = useState<"ENTRADA" | "SALIDA" | "TRANSFERENCIA">("TRANSFERENCIA");
  const [destinoId, setDestinoId] = useState("");
  const [personaId, setPersonaId] = useState("");
  const [productoId, setProductoId] = useState("");
  const [cantidad, setCantidad] = useState("");
  const [series, setSeries] = useState("");
  const [documento, setDocumento] = useState("");
  const [guardando, setGuardando] = useState(false);

  const producto = productos.find((p) => p.id === productoId);
  const disponible = stock.find((s) => s.productoId === productoId)?.cantidad ?? 0;
  const listaSeries = series.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  const cant = producto?.requiereSerie ? listaSeries.length : Number(cantidad) || 0;
  const otrosAlmacenes = almacenes.filter((a) => a.id !== almacen.id);
  // En salidas/transferencias solo se ofrecen productos con stock en este almacén
  const opcionesProducto = tipo === "ENTRADA" ? productos : productos.filter((p) => (stock.find((s) => s.productoId === p.id)?.cantidad ?? 0) > 0);

  let error = "";
  if (!almacen.activo) error = "Este almacén está desactivado";
  else if (!productoId) error = "Elige un producto";
  else if (cant <= 0) error = producto?.requiereSerie ? "Escanea o pega las series" : "Indica la cantidad";
  else if (tipo !== "ENTRADA" && cant > disponible) error = `Solo hay ${disponible} en este almacén`;
  else if (tipo === "TRANSFERENCIA" && !destinoId) error = "Elige el almacén de destino";
  else if (tipo === "SALIDA" && !personaId) error = "Elige el técnico que recibe";

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (error) return;
    setGuardando(true);
    try {
      await api("/api/v1/movimientos", {
        method: "POST",
        body: JSON.stringify({
          empresaId,
          tipo,
          almacenOrigenId: tipo === "ENTRADA" ? undefined : almacen.id,
          almacenDestinoId: tipo === "ENTRADA" ? almacen.id : tipo === "TRANSFERENCIA" ? destinoId : undefined,
          personaId: tipo === "SALIDA" ? personaId : undefined,
          documento: documento || undefined,
          items: [{ productoId, cantidad: cant, series: listaSeries.length ? listaSeries : undefined }],
        }),
      });
      toast({ title: `${TIPO_MOV[tipo].label} registrada`, description: `${cant} × ${producto?.nombre}` });
      setCantidad(""); setSeries(""); setDocumento(""); setProductoId("");
      await onHecho();
    } catch (err) {
      avisarError(err);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="rounded-2xl bg-card p-4 shadow-sm">
      <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Movimiento rápido · ubicación principal (STOCK). Para otras ubicaciones usa Operaciones → Transferencias</p>

      <div className="mb-3 inline-flex rounded-lg bg-muted p-0.5">
        {(["TRANSFERENCIA", "SALIDA", "ENTRADA"] as const).map((t) => {
          const Icon = TIPO_MOV[t].icon;
          return (
            <button
              key={t}
              type="button"
              onClick={() => { setTipo(t); setProductoId(""); }}
              className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors",
                tipo === t ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              <Icon className="h-3.5 w-3.5" /> {TIPO_MOV[t].label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {tipo === "TRANSFERENCIA" && (
          <label className="space-y-1 text-[12px] text-muted-foreground">
            Almacén de destino
            <select className={selectCls} value={destinoId} onChange={(e) => setDestinoId(e.target.value)}>
              <option value="">— Elegir —</option>
              {otrosAlmacenes.map((a) => <option key={a.id} value={a.id}>{a.obra.nombre} · {a.nombre}</option>)}
            </select>
            {otrosAlmacenes.length === 0 && <span className="text-amber-600">Crea otro almacén para poder transferir.</span>}
          </label>
        )}
        {tipo === "SALIDA" && (
          <label className="space-y-1 text-[12px] text-muted-foreground">
            Técnico que recibe
            <select className={selectCls} value={personaId} onChange={(e) => setPersonaId(e.target.value)}>
              <option value="">— Elegir —</option>
              {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
        )}
        <label className="space-y-1 text-[12px] text-muted-foreground">
          Producto
          <select className={selectCls} value={productoId} onChange={(e) => { setProductoId(e.target.value); setSeries(""); setCantidad(""); }}>
            <option value="">— Elegir —</option>
            {opcionesProducto.map((p) => (
              <option key={p.id} value={p.id}>
                {p.sku} · {p.nombre}{tipo !== "ENTRADA" ? ` (${stock.find((s) => s.productoId === p.id)?.cantidad ?? 0})` : ""}
              </option>
            ))}
          </select>
        </label>
        {producto && !producto.requiereSerie && (
          <label className="space-y-1 text-[12px] text-muted-foreground">
            Cantidad {tipo !== "ENTRADA" && <span>(disponible: {disponible})</span>}
            <Input type="number" min={1} step={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </label>
        )}
        <label className="space-y-1 text-[12px] text-muted-foreground">
          Guía / documento (opcional)
          <Input value={documento} onChange={(e) => setDocumento(e.target.value)} placeholder="Ej: EG07-00005170" />
        </label>
      </div>

      {producto?.requiereSerie && (
        <label className="mt-3 block space-y-1 text-[12px] text-muted-foreground">
          Series ({listaSeries.length}) — este producto se controla por serie: escanea o pega una por línea
          <Textarea rows={4} value={series} onChange={(e) => setSeries(e.target.value)} className="font-mono text-[12px]" />
        </label>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <p className={cn("text-[12px]", error ? "text-muted-foreground" : "text-emerald-600")}>
          {error || `Listo: ${cant} × ${producto?.nombre}`}
        </p>
        <Button type="submit" disabled={!!error || guardando}>
          {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Registrar
        </Button>
      </div>
    </form>
  );
}

// ─────────── Técnicos / contratistas (cada uno con su almacén móvil) ───────────
function PanelPersonas({
  personas, obras, onCambio, onIrAlmacen,
}: {
  personas: Persona[];
  obras: Obra[];
  onCambio: () => Promise<void>;
  onIrAlmacen: (almacenId: string) => void;
}) {
  const perm = useContext(PermCtx);
  const [filtro, setFiltro] = useState("");
  const obrasActivas = obras.filter((o) => o.activo);
  const [obraId, setObraId] = useState(obrasActivas[0]?.id ?? "");
  const [padreId, setPadreId] = useState("");
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [dniNuevo, setDniNuevo] = useState("");
  const almacenesObra = obras.find((o) => o.id === obraId)?.almacenes ?? [];
  const zonas = almacenesObra.filter((a) => a.activo && esZona(a, almacenesObra));
  const q = normalizarNombre(filtro);
  const visibles = personas.filter((p) => !q || normalizarNombre(`${p.nombre} ${p.almacen?.codigo ?? ""} ${p.documento ?? ""}`).includes(q));
  const sinAlmacen = personas.filter((p) => p.activo && !p.almacen);

  const crearAlmacen = async (body: object, clave: string) => {
    setTrabajando(clave);
    try {
      const r = await api<{ creados?: number; errores?: string[]; almacen?: { codigo: string } }>("/api/v1/personas/almacen", { method: "POST", body: JSON.stringify(body) });
      if (r.creados !== undefined) {
        toast({ title: `${r.creados} almacén(es) móvil(es) creados`, description: r.errores?.length ? `${r.errores.length} con error: ${r.errores[0]}` : undefined });
      } else {
        toast({ title: "Almacén móvil creado", description: r.almacen?.codigo });
      }
      await onCambio();
    } catch (e) {
      avisarError(e);
    } finally {
      setTrabajando(null);
    }
  };

  const columnas: Columna<Persona>[] = [
    {
      id: "nombre", header: "Técnico", hideable: false, sortValue: (p) => p.nombre,
      cell: (p) => (
        <NombreEditable
          nombre={p.nombre}
          permiso="tecnicos"
          className="font-medium"
          onGuardar={async (nombre) => {
            await api("/api/v1/estructura", { method: "PATCH", body: JSON.stringify({ tipo: "persona", id: p.id, nombre }) });
            await onCambio();
          }}
        />
      ),
    },
    {
      id: "doc", header: "DNI", sortValue: (p) => p.documento ?? "",
      cell: (p) => (
        <DniEditable
          dni={p.documento}
          onGuardar={async (documento) => {
            await api("/api/v1/estructura", { method: "PATCH", body: JSON.stringify({ tipo: "persona", id: p.id, documento }) });
            await onCambio();
          }}
        />
      ),
    },
    {
      id: "almacen", header: "Almacén móvil", sortValue: (p) => p.almacen?.codigo ?? "",
      cell: (p) => p.almacen ? (
        <button type="button" onClick={() => onIrAlmacen(p.almacen!.id)} className="inline-flex items-center gap-2 hover:underline">
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11.5px] font-semibold">{p.almacen.codigo}</span>
          <span className="text-[12px] text-muted-foreground">Ver stock</span>
        </button>
      ) : perm.admin && p.activo && obraId ? (
        <Button size="sm" variant="outline" className="h-7 text-[12px]" disabled={!!trabajando} onClick={() => crearAlmacen({ obraId, personaId: p.id, padreId: padreId || null }, p.id)}>
          {trabajando === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Crear almacén
        </Button>
      ) : <span className="text-muted-foreground">—</span>,
    },
    { id: "salidas", header: "Salidas", align: "right", sortValue: (p) => p._count.movimientos, cell: (p) => <span className="tabular-nums">{p._count.movimientos}</span> },
    {
      id: "estado", header: "Estado", sortValue: (p) => (p.activo ? 0 : 1),
      cell: (p) => (
        <span className="flex items-center gap-2">
          {p.activo ? <StatusPill tone="ok" dot>Activo</StatusPill> : <StatusPill tone="neutral">Inactivo</StatusPill>}
          {perm.tecnicos && (
            <button
              type="button"
              title={p.activo ? "Desactivar" : "Activar"}
              aria-label={p.activo ? `Desactivar ${p.nombre}` : `Activar ${p.nombre}`}
              className="text-muted-foreground hover:text-foreground"
              onClick={async () => {
                try {
                  await api("/api/v1/estructura", { method: "PATCH", body: JSON.stringify({ tipo: "persona", id: p.id, activo: !p.activo }) });
                  await onCambio();
                } catch (e) { avisarError(e); }
              }}
            >
              <Power className="h-3.5 w-3.5" />
            </button>
          )}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        {perm.tecnicos && (
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="mb-2 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">Nuevo técnico</p>
            <CrearInline
              placeholder="Apellidos y nombres"
              existentes={personas}
              extra={
                <Input
                  value={dniNuevo} onChange={(e) => setDniNuevo(e.target.value)} inputMode="numeric" maxLength={12}
                  placeholder="DNI" className="w-32 font-mono" aria-label="DNI del técnico"
                />
              }
              onCrear={async (nombre) => {
                await api("/api/v1/personas", { method: "POST", body: JSON.stringify({ nombre, documento: dniNuevo.trim() || undefined }) });
                toast({ title: "Técnico creado" });
                setDniNuevo("");
                await onCambio();
              }}
            />
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">Con el DNI, al cargar SOT basta escribir el DNI del técnico y Pirwa pone su nombre.</p>
          </div>
        )}
        {perm.admin && (
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">Almacenes móviles</p>
            <p className="mb-2 text-[12px] text-muted-foreground">
              Cada técnico tiene su propio almacén para saber qué material tiene en campo. Se crea en el proyecto y la zona elegidos (p. ej. Almacén Norte), con sus ubicaciones STOCK, AVERIADOS y BACKLOG.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select className={cn(selectCls, "h-8 w-48 text-[12.5px]")} value={obraId} onChange={(e) => { setObraId(e.target.value); setPadreId(""); }} aria-label="Proyecto de los almacenes móviles">
                {obrasActivas.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
              <select className={cn(selectCls, "h-8 w-48 text-[12.5px]")} value={padreId} onChange={(e) => setPadreId(e.target.value)} aria-label="Almacén de zona">
                <option value="">Sin almacén de zona</option>
                {zonas.map((z) => <option key={z.id} value={z.id}>Zona: {z.nombre}</option>)}
              </select>
              <Button size="sm" className="h-8" disabled={!obraId || sinAlmacen.length === 0 || !!trabajando} onClick={() => crearAlmacen({ obraId, todos: true, padreId: padreId || null }, "todos")}>
                {trabajando === "todos" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Warehouse className="h-3.5 w-3.5" />}
                Crear para {sinAlmacen.length} técnico(s) sin almacén
              </Button>
            </div>
          </div>
        )}
      </div>
      <DataTable
        columns={columnas}
        rows={visibles}
        getRowId={(p) => p.id}
        defaultSort={{ id: "nombre", dir: "asc" }}
        toolbar={<Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar técnico, código o DNI…" className="h-8 w-full text-[13px] sm:w-72" />}
        emptyMessage="Aún no hay técnicos"
        dense
      />
    </div>
  );
}
