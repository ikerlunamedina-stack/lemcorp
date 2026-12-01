"use client";
// Piezas del inicio del técnico (/tecnico), pensadas para el celular:
//  - MiStockResumen: cuánto vale lo que tiene en su poder, cuántos productos/unidades/equipos y lo que debe devolver.
//  - HoyHorario: sus actividades de hoy (su horario personal, con alarma) y la ventana para armar su semana.
//  - BlocNotas: su bloc de notas personal (solo él lo ve).
import { useState } from "react";
import Link from "next/link";
import { Bell, BellOff, CalendarClock, ChevronRight, Loader2, Package, Pin, PinOff, Plus, StickyNote, Trash2 } from "lucide-react";
import { Field } from "@/components/lem/corp";
import { Esqueleto } from "@/components/lem/esqueleto";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

const tarjeta = "rounded-xl border border-border bg-card";
const n = (x: number) => x.toLocaleString("es-PE");
const soles = (x: number) => `S/ ${x.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const avisarError = (e: unknown) => toast({ title: "No se pudo", description: String((e as Error)?.message ?? e), variant: "destructive" });

async function api<T>(url: string, metodo: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error ?? "No se pudo guardar");
  return j as T;
}

/** "08:30" → "8:30 a. m." */
function hora12(h: string | null) {
  if (!h) return "";
  const [hh, mm] = h.split(":").map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "a. m." : "p. m."}`;
}

// ─────────── Mi stock ───────────

interface FilaStock { productoId: string; ubicacion: string; cantidad: number; precio: number | null; equiposConSerie: number }

export function MiStockResumen({ almacenId, titulo = "Mi stock" }: { almacenId: string; titulo?: string }) {
  const { datos, error } = useDatos<{ ok: boolean; error?: string; stock: FilaStock[] }>(`/api/v1/stock?almacenId=${almacenId}`);
  const filas = (datos?.stock ?? []).filter((f) => f.cantidad > 0);
  const enPoder = filas.filter((f) => !f.ubicacion.toUpperCase().endsWith("/RETIRO"));
  const porDevolver = filas.filter((f) => f.ubicacion.toUpperCase().endsWith("/RETIRO")).reduce((s, f) => s + f.cantidad, 0);
  const valor = enPoder.reduce((s, f) => s + f.cantidad * (f.precio ?? 0), 0);
  const hayPrecios = enPoder.some((f) => (f.precio ?? 0) > 0);
  const unidades = enPoder.reduce((s, f) => s + f.cantidad, 0);
  const productos = new Set(enPoder.map((f) => f.productoId)).size;
  const equipos = enPoder.reduce((s, f) => s + f.equiposConSerie, 0);

  return (
    <Link href={`/stock/${almacenId}`} className={cn(tarjeta, "mb-4 block p-3.5 transition-[background-color,transform] duration-150 hover:bg-accent/50 active:scale-[0.99]")}>
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"><Package className="h-3.5 w-3.5" /> {titulo}</p>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </div>
      {error ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">No se pudo cargar tu stock.</p>
      ) : !datos ? (
        <><Esqueleto className="mt-3 h-7 w-32" /><Esqueleto className="mt-3 h-3.5 w-48" /></>
      ) : (
        <>
          <p className="mt-2 text-[26px] font-semibold leading-none tracking-tight tabular-nums">
            {hayPrecios ? soles(valor) : `${n(unidades)} und`}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">{hayPrecios ? "Valor del material en tu poder" : "Material en tu poder (sin precios cargados)"}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
            {[{ v: productos, t: "Productos" }, { v: unidades, t: "Unidades" }, { v: equipos, t: "Equipos" }].map((c) => (
              <div key={c.t}>
                <p className="text-[16px] font-semibold tabular-nums">{n(c.v)}</p>
                <p className="text-[11px] text-muted-foreground">{c.t}</p>
              </div>
            ))}
          </div>
          {porDevolver > 0 && (
            <p className="mt-3 rounded-md bg-warn/10 px-2.5 py-1.5 text-[12px] text-warn">{n(porDevolver)} {porDevolver === 1 ? "equipo retirado" : "equipos retirados"} por devolver al almacén</p>
          )}
        </>
      )}
    </Link>
  );
}

// ─────────── Horario de hoy ───────────

interface Actividad { id: string; titulo: string; dias: number[]; horaInicio: string; horaFin: string | null; alarma: boolean }
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DIAS_LARGO = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0]; // la semana empieza el lunes
const URL_HORARIO = "/api/v1/mi-horario";

/** "Lun a Sáb", "Lun, Mié, Vie", "Todos los días" */
function textoDias(dias: number[]) {
  if (dias.length === 7) return "Todos los días";
  const orden = ORDEN_DIAS.filter((d) => dias.includes(d));
  const idx = orden.map((d) => ORDEN_DIAS.indexOf(d));
  const seguidos = idx.length > 2 && idx.every((x, i) => i === 0 || x === idx[i - 1] + 1);
  return seguidos ? `${DIAS[orden[0]]} a ${DIAS[orden[orden.length - 1]]}` : orden.map((d) => DIAS[d]).join(", ");
}

/** `enTarjeta`: dentro de una tarjeta del Inicio (que ya pone el título): solo la lista y el botón "Mi horario". */
export function HoyHorario({ enTarjeta = false }: { enTarjeta?: boolean } = {}) {
  const { datos, error, recargar } = useDatos<{ ok: boolean; error?: string; actividades: Actividad[] }>(URL_HORARIO);
  const [abierto, setAbierto] = useState(false);
  const ahora = new Date();
  const hoy = ahora.getDay();
  const hhmm = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
  const deHoy = (datos?.actividades ?? []).filter((a) => a.dias.includes(hoy));
  // La que está en curso (o, si no hay, la siguiente) se resalta
  const enCurso = deHoy.find((a) => a.horaInicio <= hhmm && (a.horaFin ? hhmm < a.horaFin : false));
  const siguiente = enCurso ?? deHoy.find((a) => a.horaInicio > hhmm);
  const refrescar = () => { olvidarDatos(URL_HORARIO); recargar(); window.dispatchEvent(new Event("pirwa-horario-personal")); };

  return (
    <section className={enTarjeta ? "flex flex-1 flex-col" : cn(tarjeta, "mb-4 p-3.5")}>
      <div className={cn("flex items-center gap-2", enTarjeta ? "order-last mt-auto justify-end border-t border-border pt-2" : "justify-between")}>
        {!enTarjeta && <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" /> Hoy · {DIAS_LARGO[hoy]}</p>}
        <button type="button" onClick={() => setAbierto(true)} className="text-[12.5px] font-medium text-primary hover:underline">{enTarjeta ? "Mi horario →" : "Mi horario"}</button>
      </div>
      {error ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">No se pudo cargar tu horario.</p>
      ) : !datos ? (
        <Esqueleto className="mt-3 h-10 w-full" />
      ) : deHoy.length === 0 ? (
        <button type="button" onClick={() => setAbierto(true)} className="mt-2 w-full rounded-lg border border-dashed border-border px-3 py-3 text-left text-[12.5px] text-muted-foreground hover:bg-accent/40">
          {datos.actividades.length ? "Nada programado para hoy." : "Arma tu horario: salida a campo, recojo de material, almuerzo… con alarma en tu celular."}
        </button>
      ) : (
        <ul className="mt-2 space-y-1">
          {deHoy.map((a) => {
            const pasada = (a.horaFin ?? a.horaInicio) < hhmm && a !== enCurso;
            const destacada = a === siguiente;
            return (
              <li key={a.id} className={cn("flex items-center gap-3 rounded-lg px-2.5 py-2", destacada && "bg-primary/10")}>
                <span className={cn("w-[74px] shrink-0 text-[12.5px] tabular-nums", destacada ? "font-semibold text-primary" : "text-muted-foreground", pasada && "line-through opacity-60")}>{hora12(a.horaInicio)}</span>
                <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", pasada && "text-muted-foreground")}>{a.titulo}</span>
                {destacada && <span className="shrink-0 text-[11px] font-medium text-primary">{a === enCurso ? "Ahora" : "Sigue"}</span>}
                {!a.alarma && <BellOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Sin alarma" />}
              </li>
            );
          })}
        </ul>
      )}
      {abierto && <DialogoHorario actividades={datos?.actividades ?? []} onCerrar={() => setAbierto(false)} onCambio={refrescar} />}
    </section>
  );
}

const VACIO = { id: "", titulo: "", dias: [1, 2, 3, 4, 5, 6], horaInicio: "08:00", horaFin: "", alarma: true };

function DialogoHorario({ actividades, onCerrar, onCambio }: { actividades: Actividad[]; onCerrar: () => void; onCambio: () => void }) {
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);
  const editando = !!form.id;
  const listo = form.titulo.trim().length > 0 && form.dias.length > 0 && !!form.horaInicio && (!form.horaFin || form.horaFin > form.horaInicio);

  const guardar = async () => {
    setGuardando(true);
    try {
      const cuerpo = { titulo: form.titulo, dias: form.dias, horaInicio: form.horaInicio, horaFin: form.horaFin || null, alarma: form.alarma };
      if (editando) await api(URL_HORARIO, "PATCH", { id: form.id, ...cuerpo });
      else await api(URL_HORARIO, "POST", cuerpo);
      toast({ title: editando ? "Actividad actualizada" : "Actividad agregada", description: `${form.titulo.trim()} · ${hora12(form.horaInicio)}` });
      setForm(VACIO);
      onCambio();
    } catch (e) { avisarError(e); } finally { setGuardando(false); }
  };
  const borrar = async (a: Actividad) => {
    if (!window.confirm(`¿Borrar «${a.titulo}» de tu horario?`)) return;
    try { await api(`${URL_HORARIO}?id=${a.id}`, "DELETE"); if (form.id === a.id) setForm(VACIO); onCambio(); } catch (e) { avisarError(e); }
  };
  const alternarDia = (d: number) => setForm((f) => ({ ...f, dias: f.dias.includes(d) ? f.dias.filter((x) => x !== d) : [...f.dias, d] }));

  return (
    <Dialog open onOpenChange={(v) => !v && !guardando && onCerrar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mi horario</DialogTitle>
          <DialogDescription>Tus actividades de la semana. Las que tienen alarma suenan en tu celular a la hora de inicio (con Pirwa abierto).</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="space-y-3 rounded-lg border border-border p-3">
            <p className="text-[12px] font-semibold text-muted-foreground">{editando ? "Editar actividad" : "Nueva actividad"}</p>
            <Field label="Actividad"><Input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ej.: Recojo de material en almacén" className="h-10" maxLength={120} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Inicio"><Input type="time" value={form.horaInicio} onChange={(e) => setForm({ ...form, horaInicio: e.target.value })} className="h-10" /></Field>
              <Field label="Fin (opcional)"><Input type="time" value={form.horaFin} onChange={(e) => setForm({ ...form, horaFin: e.target.value })} className="h-10" /></Field>
            </div>
            <div>
              <p className="mb-1.5 text-[11.5px] font-medium text-muted-foreground">Días</p>
              <div className="flex gap-1">
                {ORDEN_DIAS.map((d) => (
                  <button key={d} type="button" onClick={() => alternarDia(d)} aria-pressed={form.dias.includes(d)}
                    className={cn("h-9 flex-1 rounded-md border text-[12px] font-medium transition-colors", form.dias.includes(d) ? "border-primary bg-primary/12 text-primary" : "border-border text-muted-foreground hover:bg-accent/60")}>
                    {DIAS[d]}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={form.alarma} onChange={(e) => setForm({ ...form, alarma: e.target.checked })} />
              Que suene la alarma
            </label>
            <div className="flex gap-2">
              <Button size="sm" disabled={!listo || guardando} onClick={guardar}>{guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : !editando && <Plus className="h-4 w-4" />} {editando ? "Guardar cambios" : "Agregar"}</Button>
              {editando && <Button size="sm" variant="outline" onClick={() => setForm(VACIO)}>Cancelar</Button>}
            </div>
          </div>

          {actividades.length === 0 ? (
            <p className="py-2 text-center text-[12.5px] text-muted-foreground">Todavía no tienes actividades.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {actividades.map((a) => (
                <li key={a.id} className={cn("flex items-center gap-2 px-3 py-2.5", form.id === a.id && "bg-accent/50")}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setForm({ id: a.id, titulo: a.titulo, dias: a.dias, horaInicio: a.horaInicio, horaFin: a.horaFin ?? "", alarma: a.alarma })}>
                    <span className="block truncate text-[13.5px] font-medium">{a.titulo}</span>
                    <span className="block text-[12px] text-muted-foreground">{hora12(a.horaInicio)}{a.horaFin ? ` – ${hora12(a.horaFin)}` : ""} · {textoDias(a.dias)}</span>
                  </button>
                  {a.alarma ? <Bell className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Con alarma" /> : <BellOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Sin alarma" />}
                  <button type="button" onClick={() => void borrar(a)} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive" aria-label={`Borrar ${a.titulo}`}><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────── Bloc de notas ───────────

interface Nota { id: string; texto: string; fijada: boolean; updatedAt: string }
const URL_NOTAS = "/api/v1/mis-notas";
const VISIBLES = 4;

export function BlocNotas() {
  const { datos, error, recargar } = useDatos<{ ok: boolean; error?: string; notas: Nota[] }>(URL_NOTAS);
  const [texto, setTexto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const refrescar = () => { olvidarDatos(URL_NOTAS); recargar(); };
  const notas = datos?.notas ?? [];
  const mostradas = verTodas ? notas : notas.slice(0, VISIBLES);

  const agregar = async () => {
    setGuardando(true);
    try { await api(URL_NOTAS, "POST", { texto }); setTexto(""); refrescar(); } catch (e) { avisarError(e); } finally { setGuardando(false); }
  };
  const guardarEdicion = async () => {
    if (!editando) return;
    try { await api(URL_NOTAS, "PATCH", editando); setEditando(null); refrescar(); } catch (e) { avisarError(e); }
  };
  const fijar = async (nota: Nota) => { try { await api(URL_NOTAS, "PATCH", { id: nota.id, fijada: !nota.fijada }); refrescar(); } catch (e) { avisarError(e); } };
  const borrar = async (nota: Nota) => {
    if (!window.confirm("¿Borrar esta nota?")) return;
    try { await api(`${URL_NOTAS}?id=${nota.id}`, "DELETE"); refrescar(); } catch (e) { avisarError(e); }
  };

  return (
    <section className={cn(tarjeta, "mb-5 p-3.5")}>
      <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"><StickyNote className="h-3.5 w-3.5" /> Bloc de notas</p>
      <div className="mt-2.5 flex items-end gap-2">
        <Textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Anota algo: dirección, código, pendiente…" className="min-h-0 text-[13.5px]" maxLength={2000} aria-label="Nueva nota" />
        <Button size="sm" className="h-10 shrink-0" disabled={!texto.trim() || guardando} onClick={agregar} aria-label="Guardar nota">
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        </Button>
      </div>
      {error ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">No se pudieron cargar tus notas.</p>
      ) : !datos ? (
        <Esqueleto className="mt-3 h-12 w-full" />
      ) : notas.length > 0 && (
        <ul className="mt-3 space-y-2">
          {mostradas.map((nota) => (
            <li key={nota.id} className={cn("rounded-lg border px-3 py-2.5", nota.fijada ? "border-primary/30 bg-primary/5" : "border-border")}>
              {editando?.id === nota.id ? (
                <div className="space-y-2">
                  <Textarea rows={3} value={editando.texto} onChange={(e) => setEditando({ id: nota.id, texto: e.target.value })} className="text-[13.5px]" maxLength={2000} autoFocus />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!editando.texto.trim()} onClick={guardarEdicion}>Guardar</Button>
                    <Button size="sm" variant="outline" onClick={() => setEditando(null)}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => setEditando({ id: nota.id, texto: nota.texto })} className="min-w-0 flex-1 text-left">
                    <span className="block whitespace-pre-wrap break-words text-[13.5px]">{nota.texto}</span>
                    <span className="mt-1 block text-[11px] text-muted-foreground">{new Date(nota.updatedAt).toLocaleString("es-PE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                  </button>
                  <button type="button" onClick={() => void fijar(nota)} className={cn("rounded p-1.5 hover:bg-accent", nota.fijada ? "text-primary" : "text-muted-foreground")} aria-label={nota.fijada ? "Quitar de arriba" : "Fijar arriba"}>
                    {nota.fijada ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  </button>
                  <button type="button" onClick={() => void borrar(nota)} className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive" aria-label="Borrar nota"><Trash2 className="h-4 w-4" /></button>
                </div>
              )}
            </li>
          ))}
          {notas.length > VISIBLES && (
            <li><button type="button" onClick={() => setVerTodas((v) => !v)} className="w-full py-1 text-center text-[12.5px] font-medium text-primary">{verTodas ? "Ver menos" : `Ver todas (${notas.length})`}</button></li>
          )}
        </ul>
      )}
    </section>
  );
}
