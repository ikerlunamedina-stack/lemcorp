"use client";
// Tareas con plazo (sección Personal).
// - Todos (también el técnico): "Mis tareas": empezar, marcar hecha con una nota. SOLO quien tiene la tarea la empieza o la termina.
// - ADMIN y logística (pedido del dueño: "el admin solo ve cómo va el proceso"): "Del equipo" (su vista por defecto) para
//   asignar con plazo y prioridad y SEGUIR el avance (asignada → empezó → terminó, con fecha y hora); editar, cancelar,
//   reabrir y borrar. No empiezan ni terminan tareas de otros.
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarClock, Check, CircleDot, ListTodo, Loader2, Pencil, Play, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Field, KpiCard, PageBody, StatusPill, selectCorp, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { ROL_USUARIO_META, type RolUsuario } from "@/lib/auth-shared";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { ESTADO_TAREA, PRIORIDAD_TAREA, horaPeru, plazoTarea, type EstadoTarea, type PrioridadTarea } from "@/lib/personal-meta";
import { cn } from "@/lib/utils";

interface Tarea {
  id: string; titulo: string; descripcion: string | null; asignadoId: string; asignado: string; asignadoRol: RolUsuario | null;
  creadoPor: string; prioridad: PrioridadTarea; estado: EstadoTarea; fechaLimite: string | null; nota: string | null;
  iniciadaEn: string | null; terminadaEn: string | null; createdAt: string;
}
interface Persona { id: string; nombre: string; rol: RolUsuario; almacen: { nombre: string } | null; rolEmpresa: { nombre: string } | null }
interface Respuesta { ok: boolean; error?: string; tareas: Tarea[]; personas?: Persona[] }

const TONO_ESTADO: Record<EstadoTarea, Tono> = { PENDIENTE: "neutral", EN_CURSO: "info", HECHA: "ok", CANCELADA: "neutral" };
const TONO_PRIORIDAD: Record<PrioridadTarea, Tono> = { ALTA: "danger", MEDIA: "warn", BAJA: "neutral" };
const TONO_PLAZO: Record<string, Tono> = { VENCIDA: "danger", HOY: "warn", PRONTO: "warn", A_TIEMPO: "neutral" };
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "2-digit", month: "short", timeZone: "America/Lima" });
const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });
const sumarDias = (n: number) => horaPeru(new Date(Date.now() + n * 86_400_000)).dia;

interface Form { id?: string; titulo: string; descripcion: string; asignadoId: string; prioridad: PrioridadTarea; fechaLimite: string }

async function llamar(metodo: string, cuerpo?: unknown, q = "") {
  const r = await fetch("/api/v1/tareas" + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error ?? "No se pudo guardar");
  olvidarDatos("/api/v1/tareas");
  olvidarDatos("/api/v1/avisos");
  return j;
}
const avisarError = (e: unknown) => toast({ title: "No se pudo", description: e instanceof Error ? e.message : String(e), variant: "destructive" });

export default function TareasPage() {
  // useSearchParams necesita un Suspense alrededor para que la página se pueda armar de antemano
  return <Suspense><Tareas /></Suspense>;
}

function Tareas() {
  const { usuario } = useAuth();
  const logistica = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const params = useSearchParams();
  const pedida = params.get("vista");
  const [vistaElegida, setVista] = useState<"mias" | "equipo" | null>(pedida === "equipo" || pedida === "mias" ? pedida : null);
  const vista = vistaElegida ?? (logistica ? "equipo" : "mias");
  const deEquipo = logistica && vista === "equipo";
  const url = usuario ? (deEquipo ? "/api/v1/tareas?todas=1" : "/api/v1/tareas") : null;
  const { datos, error, cargando, recargar } = useDatos<Respuesta>(url);
  const { datos: equipo } = useDatos<Respuesta>(logistica ? "/api/v1/tareas?todas=1" : null);
  const personas = equipo?.personas ?? [];

  const [filtro, setFiltro] = useState<"abiertas" | "vencidas" | "cerradas">("abiertas");
  const [persona, setPersona] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [terminar, setTerminar] = useState<Tarea | null>(null);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const todas = useMemo(() => datos?.tareas ?? [], [datos]);
  const abiertas = todas.filter((t) => t.estado === "PENDIENTE" || t.estado === "EN_CURSO");
  const vencidas = abiertas.filter((t) => plazoTarea(t.fechaLimite, t.estado)?.tipo === "VENCIDA");
  const lista = todas
    .filter((t) => (filtro === "abiertas" ? abiertas.includes(t) : filtro === "vencidas" ? vencidas.includes(t) : !abiertas.includes(t)))
    .filter((t) => !persona || t.asignadoId === persona);

  const accion = async (t: Tarea, cuerpo: Record<string, unknown>, mensaje: string) => {
    setOcupado(t.id);
    try {
      await llamar("PATCH", { id: t.id, ...cuerpo });
      toast({ title: mensaje, description: t.titulo });
      recargar();
    } catch (e) { avisarError(e); } finally { setOcupado(null); }
  };

  const guardar = async () => {
    if (!form) return;
    setOcupado("form");
    try {
      const cuerpo = { titulo: form.titulo, descripcion: form.descripcion || null, asignadoId: form.asignadoId, prioridad: form.prioridad, fechaLimite: form.fechaLimite || null };
      await llamar(form.id ? "PATCH" : "POST", form.id ? { id: form.id, ...cuerpo } : cuerpo);
      toast({ title: form.id ? "Tarea actualizada" : "Tarea asignada", description: form.titulo });
      setForm(null);
      recargar();
    } catch (e) { avisarError(e); } finally { setOcupado(null); }
  };

  const borrar = async (t: Tarea) => {
    if (!confirm(`¿Borrar la tarea "${t.titulo}"? Si solo ya no se hará, mejor cancélala (queda en el historial).`)) return;
    try { await llamar("DELETE", undefined, `?id=${encodeURIComponent(t.id)}`); toast({ title: "Tarea borrada" }); recargar(); } catch (e) { avisarError(e); }
  };

  const nueva = () => setForm({ titulo: "", descripcion: "", asignadoId: personas[0]?.id ?? "", prioridad: "MEDIA", fechaLimite: sumarDias(1) });
  const editar = (t: Tarea) => setForm({
    id: t.id, titulo: t.titulo, descripcion: t.descripcion ?? "", asignadoId: t.asignadoId, prioridad: t.prioridad,
    fechaLimite: t.fechaLimite ? horaPeru(new Date(t.fechaLimite)).dia : "",
  });

  return (
    <AppShell>
      <PageBody className="mx-auto max-w-5xl">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Personal</p>
            <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight"><ListTodo className="h-5 w-5 text-muted-foreground" /> Tareas</h1>
            <p className="text-[12px] text-muted-foreground">{logistica ? "Asigna tareas con un plazo y sigue cómo avanzan." : "Lo que te asignaron y para cuándo. Márcalas hechas al terminar."}</p>
          </div>
          {logistica && <Button type="button" onClick={nueva} disabled={!personas.length}><Plus className="h-4 w-4" /> Asignar tarea</Button>}
        </div>

        {logistica && (
          <div className="mb-4 flex rounded-md border border-border p-0.5 sm:w-fit">
            {([["mias", "Mis tareas"], ["equipo", "Del equipo"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => { setVista(k); setPersona(""); }}
                className={cn("h-8 flex-1 rounded px-4 text-[12.5px] font-medium sm:flex-none", vista === k ? "bg-accent text-foreground" : "text-muted-foreground")}>
                {l}
              </button>
            ))}
          </div>
        )}

        <div className="mb-4 grid grid-cols-3 gap-3">
          <KpiCard label="Abiertas" value={abiertas.length} icon={CircleDot} />
          <KpiCard label="Vencidas" value={vencidas.length} icon={CalendarClock} accent={vencidas.length ? "danger" : undefined} />
          <KpiCard label="Hechas (30 días)" value={todas.filter((t) => t.estado === "HECHA").length} icon={Check} accent="ok" />
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border p-0.5">
            {([["abiertas", "Abiertas"], ["vencidas", "Vencidas"], ["cerradas", "Cerradas"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFiltro(k)}
                className={cn("h-7 rounded px-2.5 text-[12px] font-medium", filtro === k ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {l}
              </button>
            ))}
          </div>
          {deEquipo && (
            <select className={cn(selectCorp, "h-8 w-48")} value={persona} onChange={(e) => setPersona(e.target.value)} aria-label="Persona">
              <option value="">Todas las personas</option>
              {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          )}
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
        {cargando ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-lg border border-border bg-card" />)}</div>
        ) : !lista.length ? (
          <p className="rounded-lg border border-dashed border-border py-12 text-center text-[12.5px] text-muted-foreground">
            {filtro === "abiertas" ? (deEquipo ? "No hay tareas abiertas en el equipo." : "No tienes tareas pendientes. ¡Todo al día!") : filtro === "vencidas" ? "Nada vencido." : "No hay tareas cerradas en los últimos 30 días."}
          </p>
        ) : (
          <ul className="space-y-2">
            {lista.map((t) => {
              const plazo = plazoTarea(t.fechaLimite, t.estado);
              const mia = t.asignadoId === usuario?.id;
              const abierta = t.estado === "PENDIENTE" || t.estado === "EN_CURSO";
              return (
                <li key={t.id} className={cn("rounded-lg border bg-card p-3.5", plazo?.tipo === "VENCIDA" ? "border-danger/40" : "border-border")}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-[14px] font-semibold", !abierta && "text-muted-foreground line-through decoration-1")}>{t.titulo}</p>
                      {t.descripcion && <p className="mt-0.5 whitespace-pre-line text-[12.5px] text-muted-foreground">{t.descripcion}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                        <StatusPill tone={TONO_ESTADO[t.estado]}>{ESTADO_TAREA[t.estado]}</StatusPill>
                        <StatusPill tone={TONO_PRIORIDAD[t.prioridad]}>Prioridad {PRIORIDAD_TAREA[t.prioridad].toLowerCase()}</StatusPill>
                        {t.fechaLimite && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Para el {fecha(t.fechaLimite)}</span>}
                        {plazo && <StatusPill tone={TONO_PLAZO[plazo.tipo]}>{plazo.texto}</StatusPill>}
                        {deEquipo && <span>· {t.asignado}{t.asignadoRol ? ` (${ROL_USUARIO_META[t.asignadoRol].label})` : ""}</span>}
                        {!deEquipo && <span>· asignó {t.creadoPor}</span>}
                      </div>
                      {mia
                        ? t.terminadaEn && <p className="mt-1.5 text-[11.5px] text-muted-foreground">{t.estado === "HECHA" ? "Terminada" : "Cerrada"} el {fechaHora(t.terminadaEn)}{t.nota ? ` · "${t.nota}"` : ""}</p>
                        : <Avance t={t} />}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {abierta && mia && t.estado === "PENDIENTE" && (
                        <Button type="button" size="sm" variant="outline" disabled={ocupado === t.id} onClick={() => void accion(t, { estado: "EN_CURSO" }, "Tarea empezada")}><Play className="h-3.5 w-3.5" /> Empezar</Button>
                      )}
                      {abierta && mia && (
                        <Button type="button" size="sm" disabled={ocupado === t.id} onClick={() => { setTerminar(t); setNota(""); }}>
                          {ocupado === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Hecha
                        </Button>
                      )}
                      {logistica && !abierta && (
                        <Button type="button" size="sm" variant="outline" disabled={ocupado === t.id} onClick={() => void accion(t, { estado: "PENDIENTE" }, "Tarea reabierta")}><RotateCcw className="h-3.5 w-3.5" /> Reabrir</Button>
                      )}
                      {logistica && abierta && (
                        <>
                          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => editar(t)} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Cancelar tarea"
                            onClick={() => { const m = prompt("¿Por qué se cancela? (opcional)"); if (m !== null) void accion(t, { estado: "CANCELADA", nota: m }, "Tarea cancelada"); }}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                      {logistica && <Button type="button" size="icon" variant="ghost" className="h-8 w-8" onClick={() => void borrar(t)} aria-label="Borrar"><Trash2 className="h-3.5 w-3.5" /></Button>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Asignar / editar */}
        <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{form?.id ? "Editar tarea" : "Asignar tarea"}</DialogTitle>
              <DialogDescription>La persona la verá en Tareas y en su campana de avisos.</DialogDescription>
            </DialogHeader>
            {form && (
              <div className="space-y-3">
                <Field label="Tarea"><Input autoFocus maxLength={160} value={form.titulo} placeholder="Ej.: Inventario de la zona norte" onChange={(e) => setForm({ ...form, titulo: e.target.value })} /></Field>
                <Field label="Detalle (opcional)"><Textarea rows={3} maxLength={2000} value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} /></Field>
                <Field label="Para">
                  <select className={selectCorp} value={form.asignadoId} onChange={(e) => setForm({ ...form, asignadoId: e.target.value })}>
                    {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.rolEmpresa?.nombre ?? ROL_USUARIO_META[p.rol].label}{p.almacen ? ` · ${p.almacen.nombre}` : ""}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Plazo aproximado" hint="Hasta el fin de ese día">
                    <Input type="date" value={form.fechaLimite} min={horaPeru().dia} onChange={(e) => setForm({ ...form, fechaLimite: e.target.value })} />
                  </Field>
                  <Field label="Prioridad">
                    <select className={selectCorp} value={form.prioridad} onChange={(e) => setForm({ ...form, prioridad: e.target.value as PrioridadTarea })}>
                      {(Object.keys(PRIORIDAD_TAREA) as PrioridadTarea[]).map((p) => <option key={p} value={p}>{PRIORIDAD_TAREA[p]}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="flex flex-wrap gap-1">
                  {[["Hoy", 0], ["Mañana", 1], ["En 3 días", 3], ["En 1 semana", 7]].map(([l, n]) => (
                    <button key={l} type="button" onClick={() => setForm({ ...form, fechaLimite: sumarDias(n as number) })}
                      className="h-7 rounded-md border border-border px-2 text-[11.5px] text-muted-foreground hover:text-foreground">{l}</button>
                  ))}
                  <button type="button" onClick={() => setForm({ ...form, fechaLimite: "" })} className="h-7 rounded-md border border-border px-2 text-[11.5px] text-muted-foreground hover:text-foreground">Sin plazo</button>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
                  <Button type="button" onClick={() => void guardar()} disabled={ocupado === "form" || !form.titulo.trim() || !form.asignadoId}>
                    {ocupado === "form" && <Loader2 className="h-4 w-4 animate-spin" />} {form.id ? "Guardar" : "Asignar"}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Marcar hecha */}
        <Dialog open={!!terminar} onOpenChange={(o) => !o && setTerminar(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Marcar como hecha</DialogTitle>
              <DialogDescription>{terminar?.titulo}</DialogDescription>
            </DialogHeader>
            <Field label="Nota (opcional)" hint="Qué hiciste o algo que logística deba saber">
              <Textarea rows={3} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setTerminar(null)}>Cancelar</Button>
              <Button type="button" onClick={() => { const t = terminar!; setTerminar(null); void accion(t, { estado: "HECHA", nota: nota || null }, "Tarea hecha"); }}>
                <Check className="h-4 w-4" /> Hecha
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </PageBody>
    </AppShell>
  );
}

/** Cómo va una tarea de otra persona: asignada → empezó → terminó (lo que ve logística; no la mueve). */
function Avance({ t }: { t: Tarea }) {
  const cancelada = t.estado === "CANCELADA";
  const pasos = [
    { hecho: true, texto: `Asignada el ${fechaHora(t.createdAt)}` },
    { hecho: !!t.iniciadaEn, texto: t.iniciadaEn ? `Empezó el ${fechaHora(t.iniciadaEn)}` : "Aún no la empieza" },
    cancelada
      ? { hecho: true, texto: `Cancelada el ${t.terminadaEn ? fechaHora(t.terminadaEn) : "—"}`, cancelada: true }
      : { hecho: t.estado === "HECHA", texto: t.estado === "HECHA" && t.terminadaEn ? `Terminó el ${fechaHora(t.terminadaEn)}` : "Sin terminar" },
  ];
  return (
    <div className="mt-2.5">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11.5px]">
        {pasos.map((p, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span className={cn("mx-0.5 h-px w-4", p.hecho ? "bg-foreground/40" : "bg-border")} />}
            <span className={cn("inline-block h-2 w-2 rounded-full", "cancelada" in p && p.cancelada ? "bg-danger" : p.hecho ? "bg-ok" : "border border-muted-foreground/50")} />
            <span className={p.hecho ? "text-foreground" : "text-muted-foreground"}>{p.texto}</span>
          </li>
        ))}
      </ol>
      {t.nota && <p className="mt-1 text-[11.5px] text-muted-foreground">{cancelada ? "Motivo" : "Nota"}: &ldquo;{t.nota}&rdquo;</p>}
    </div>
  );
}
