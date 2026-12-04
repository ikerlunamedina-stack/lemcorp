"use client";
// Horarios por rol (ADMIN y logística): jornada (entrada–salida, con tolerancia), horario de despacho y refrigerio
// de cada rol; y excepciones por persona (si alguien tiene horario propio de un tipo, ese manda sobre el de su rol).
import { useMemo, useState } from "react";
import { Clock, Loader2, Pencil, Plus, Trash2, User, Users } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Field, PageBody, Panel, StatusPill, selectCorp } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { ROL_USUARIO_META, type RolUsuario } from "@/lib/auth-shared";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import {
  DIAS_CORTOS, ORDEN_DIAS, ROLES_HORARIO, TIPOS_HORARIO, TIPO_HORARIO_META, TIPO_MARCA, marcaDeRol, marcaPorDefecto,
  type BloqueHorario, type TipoHorario,
} from "@/lib/personal-meta";
import { cn } from "@/lib/utils";

interface Persona { id: string; nombre: string; usuario: string; rol: RolUsuario; almacen: { nombre: string } | null; rolEmpresa: { nombre: string } | null }
interface Respuesta { ok: boolean; error?: string; bloques: BloqueHorario[]; personas: Persona[] }
const URL = "/api/v1/personal/horarios";

interface Form { id?: string; para: "rol" | "persona"; rol: string; usuarioId: string; tipo: TipoHorario; dias: number[]; horaInicio: string; horaFin: string; tolerancia: string }
const NUEVO: Form = { para: "rol", rol: "ALMACENERO", usuarioId: "", tipo: "JORNADA", dias: [1, 2, 3, 4, 5], horaInicio: "08:00", horaFin: "18:00", tolerancia: "5" };

/** "Lun a Vie" / "Lun, Mié, Vie" / "Todos los días" */
function textoDias(dias: number[]) {
  const orden = ORDEN_DIAS.filter((d) => dias.includes(d));
  if (orden.length === 7) return "Todos los días";
  const pos = orden.map((d) => ORDEN_DIAS.indexOf(d));
  const seguidos = pos.every((p, i) => i === 0 || p === pos[i - 1] + 1);
  return seguidos && orden.length > 2 ? `${DIAS_CORTOS[orden[0]]} a ${DIAS_CORTOS[orden.at(-1)!]}` : orden.map((d) => DIAS_CORTOS[d]).join(", ");
}

const tonoTipo: Record<string, "primary" | "info" | "neutral"> = { JORNADA: "primary", DESPACHO: "info", REFRIGERIO: "neutral" };

export default function HorariosPage() {
  const { usuario } = useAuth();
  const puede = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const { datos, error, cargando, recargar } = useDatos<Respuesta>(puede ? URL : null);
  const [form, setForm] = useState<Form | null>(null);
  const [guardando, setGuardando] = useState(false);

  const todos = useMemo(() => datos?.bloques ?? [], [datos]);
  // Las filas "MARCA" (quién marca asistencia) no son horarios: se muestran como interruptor en cada rol
  const bloques = useMemo(() => todos.filter((b) => b.tipo !== TIPO_MARCA), [todos]);
  const marcaRol = (rol: string) => marcaDeRol(todos, rol) ?? marcaPorDefecto(rol);
  const [cambiandoMarca, setCambiandoMarca] = useState<string | null>(null);
  const alternarMarca = async (rol: string) => {
    setCambiandoMarca(rol);
    try {
      const nuevo = !marcaRol(rol);
      await llamar("PUT", { rol, marca: nuevo });
      toast({ title: nuevo ? `${ROL_USUARIO_META[rol as RolUsuario].label}: marca asistencia` : `${ROL_USUARIO_META[rol as RolUsuario].label}: ya no marca asistencia` });
    } catch (e) {
      toast({ title: "No se pudo cambiar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setCambiandoMarca(null);
    }
  };
  const personas = useMemo(() => datos?.personas ?? [], [datos]);
  const nombre = useMemo(() => new Map(personas.map((p) => [p.id, p])), [personas]);
  const cuantos = (rol: string) => personas.filter((p) => p.rol === rol).length;

  const llamar = async (metodo: string, cuerpo?: unknown, q = "") => {
    const r = await fetch(URL + q, { method: metodo, headers: { "Content-Type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error ?? "No se pudo guardar");
    olvidarDatos("/api/v1/asistencia");
    olvidarDatos("/api/v1/personal");
    recargar();
  };

  const guardar = async () => {
    if (!form) return;
    setGuardando(true);
    try {
      const cuerpo = {
        rol: form.para === "rol" ? form.rol : null, usuarioId: form.para === "persona" ? form.usuarioId : null,
        tipo: form.tipo, dias: form.dias, horaInicio: form.horaInicio, horaFin: form.horaFin, tolerancia: Number(form.tolerancia) || 0,
      };
      await llamar(form.id ? "PATCH" : "POST", form.id ? { id: form.id, ...cuerpo } : cuerpo);
      toast({ title: form.id ? "Horario actualizado" : "Horario creado" });
      setForm(null);
    } catch (e) {
      toast({ title: "No se pudo guardar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (b: BloqueHorario) => {
    if (!confirm(`¿Borrar el horario ${TIPO_HORARIO_META[b.tipo as TipoHorario]?.label ?? b.tipo} ${b.horaInicio}–${b.horaFin}?`)) return;
    try {
      await llamar("DELETE", undefined, `?id=${encodeURIComponent(b.id)}`);
      toast({ title: "Horario borrado" });
    } catch (e) {
      toast({ title: "No se pudo borrar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const editar = (b: BloqueHorario) => setForm({
    id: b.id, para: b.usuarioId ? "persona" : "rol", rol: b.rol ?? "ALMACENERO", usuarioId: b.usuarioId ?? "",
    tipo: b.tipo as TipoHorario, dias: b.dias, horaInicio: b.horaInicio, horaFin: b.horaFin, tolerancia: String(b.tolerancia),
  });

  const filaBloque = (b: BloqueHorario) => (
    <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[12.5px]">
      <StatusPill tone={tonoTipo[b.tipo] ?? "neutral"}>{TIPO_HORARIO_META[b.tipo as TipoHorario]?.label ?? b.tipo}</StatusPill>
      <b className="tabular-nums">{b.horaInicio}–{b.horaFin}</b>
      <span className="text-muted-foreground">{textoDias(b.dias)}</span>
      {b.tipo === "JORNADA" && <span className="text-muted-foreground">· tolerancia {b.tolerancia} min</span>}
      <span className="ml-auto flex gap-1">
        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => editar(b)} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => void borrar(b)} aria-label="Borrar"><Trash2 className="h-3.5 w-3.5" /></Button>
      </span>
    </li>
  );

  const excepciones = bloques.filter((b) => b.usuarioId);
  const personasConExcepcion = [...new Set(excepciones.map((b) => b.usuarioId!))];

  return (
    <AppShell>
      <PageBody className="mx-auto max-w-5xl">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Personal</p>
            <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight"><Clock className="h-5 w-5 text-muted-foreground" /> Horarios por rol</h1>
            <p className="text-[12px] text-muted-foreground">
              A qué hora entra y sale cada rol, cuándo se despacha y el refrigerio. Si alguien tiene otro horario, ponle uno propio.
            </p>
          </div>
          {puede && <Button type="button" onClick={() => setForm({ ...NUEVO })}><Plus className="h-4 w-4" /> Nuevo horario</Button>}
        </div>

        {usuario && !puede ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">Los horarios los arman el administrador y logística.</p>
        ) : cargando ? (
          <div className="h-60 animate-pulse rounded-lg border border-border bg-card" />
        ) : (
          <div className="space-y-4">
            {error && <p className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
            <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-[12px] text-muted-foreground">
              <b className="text-foreground">Cómo funciona:</b> la <b>jornada</b> marca la hora de entrada (con la tolerancia, en minutos, antes de contar tardanza) y de salida.
              El <b>horario de despacho</b> es cuándo se aprueba y valida material que sale: fuera de esa hora Pirwa deja hacerlo, pero avisa y lo anota en el Historial de cambios.
              Con <b>Marca asistencia</b> eliges qué roles marcan entrada y salida; por defecto todos menos el administrador.
            </div>

            {ROLES_HORARIO.map((rol) => {
              const delRol = bloques.filter((b) => !b.usuarioId && b.rol === rol);
              return (
                <Panel key={rol} flush
                  title={<><Users className="h-3.5 w-3.5" /> {ROL_USUARIO_META[rol].label} <span className="font-normal normal-case tracking-normal">· {cuantos(rol)} persona(s)</span></>}
                  actions={
                    <div className="flex items-center gap-1.5">
                      <button type="button" role="switch" aria-checked={marcaRol(rol)} disabled={cambiandoMarca === rol} onClick={() => void alternarMarca(rol)}
                        title={marcaRol(rol) ? "Este rol marca entrada y salida. Pulsa para quitarlo." : "Este rol no marca asistencia. Pulsa para activarlo."}
                        className={cn("flex h-7 items-center gap-2 rounded-md border px-2 text-[11.5px] font-medium normal-case tracking-normal transition-colors",
                          marcaRol(rol) ? "border-ok/30 bg-ok/10 text-foreground" : "border-border text-muted-foreground")}>
                        <span className={cn("relative h-3.5 w-6 rounded-full transition-colors", marcaRol(rol) ? "bg-ok" : "bg-muted-foreground/40")}>
                          <span className={cn("absolute top-0.5 h-2.5 w-2.5 rounded-full bg-background transition-all", marcaRol(rol) ? "left-3" : "left-0.5")} />
                        </span>
                        {marcaRol(rol) ? "Marca asistencia" : "No marca"}
                      </button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setForm({ ...NUEVO, rol, horaInicio: "08:00", horaFin: "18:00" })}><Plus className="h-3.5 w-3.5" /> Agregar</Button>
                    </div>
                  }>
                  {delRol.length ? <ul className="divide-y divide-border">{TIPOS_HORARIO.flatMap((t) => delRol.filter((b) => b.tipo === t)).map(filaBloque)}</ul>
                    : <p className="px-4 py-4 text-[12.5px] text-muted-foreground">{marcaRol(rol) ? "Sin horario: marca asistencia, pero no se controla la tardanza." : "No marca asistencia: no sale en el control del personal."}</p>}
                </Panel>
              );
            })}

            <Panel flush title={<><User className="h-3.5 w-3.5" /> Excepciones por persona</>}
              info="Si una persona tiene horario propio de un tipo (por ejemplo, su jornada), para ese tipo manda el suyo y no el de su rol"
              actions={<Button type="button" size="sm" variant="ghost" onClick={() => setForm({ ...NUEVO, para: "persona", usuarioId: personas[0]?.id ?? "" })}><Plus className="h-3.5 w-3.5" /> Agregar</Button>}>
              {personasConExcepcion.length ? personasConExcepcion.map((id) => {
                const p = nombre.get(id);
                return (
                  <div key={id} className="border-b border-border last:border-0">
                    <p className="px-4 pt-3 text-[12.5px] font-medium">{p?.nombre ?? "Usuario desactivado"} <span className="font-normal text-muted-foreground">{p ? `· ${p.rolEmpresa?.nombre ?? ROL_USUARIO_META[p.rol].label}` : ""}</span></p>
                    <ul className="divide-y divide-border">{excepciones.filter((b) => b.usuarioId === id).map(filaBloque)}</ul>
                  </div>
                );
              }) : <p className="px-4 py-4 text-[12.5px] text-muted-foreground">Nadie tiene horario propio: todos siguen el de su rol.</p>}
            </Panel>
          </div>
        )}

        <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{form?.id ? "Editar horario" : "Nuevo horario"}</DialogTitle>
              <DialogDescription>{form ? TIPO_HORARIO_META[form.tipo].desc : ""}</DialogDescription>
            </DialogHeader>
            {form && (
              <div className="space-y-3">
                <div className="flex rounded-md border border-border p-0.5">
                  {(["rol", "persona"] as const).map((x) => (
                    <button key={x} type="button" onClick={() => setForm({ ...form, para: x, usuarioId: form.usuarioId || personas[0]?.id || "" })}
                      className={cn("h-8 flex-1 rounded text-[12.5px] font-medium", form.para === x ? "bg-accent text-foreground" : "text-muted-foreground")}>
                      {x === "rol" ? "Para un rol" : "Para una persona"}
                    </button>
                  ))}
                </div>
                {form.para === "rol" ? (
                  <Field label="Rol">
                    <select className={selectCorp} value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value })}>
                      {ROLES_HORARIO.map((r) => <option key={r} value={r}>{ROL_USUARIO_META[r].label}</option>)}
                    </select>
                  </Field>
                ) : (
                  <Field label="Persona" hint="Para este tipo, su horario reemplaza al de su rol">
                    <select className={selectCorp} value={form.usuarioId} onChange={(e) => setForm({ ...form, usuarioId: e.target.value })}>
                      {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.rolEmpresa?.nombre ?? ROL_USUARIO_META[p.rol].label}</option>)}
                    </select>
                  </Field>
                )}
                <Field label="Tipo">
                  <select className={selectCorp} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoHorario })}>
                    {TIPOS_HORARIO.map((t) => <option key={t} value={t}>{TIPO_HORARIO_META[t].label}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={form.tipo === "JORNADA" ? "Entrada" : "Desde"}><Input type="time" value={form.horaInicio} onChange={(e) => setForm({ ...form, horaInicio: e.target.value })} /></Field>
                  <Field label={form.tipo === "JORNADA" ? "Salida" : "Hasta"}><Input type="time" value={form.horaFin} onChange={(e) => setForm({ ...form, horaFin: e.target.value })} /></Field>
                </div>
                <Field label="Días">
                  <div className="flex flex-wrap gap-1">
                    {ORDEN_DIAS.map((d) => {
                      const on = form.dias.includes(d);
                      return (
                        <button key={d} type="button" onClick={() => setForm({ ...form, dias: on ? form.dias.filter((x) => x !== d) : [...form.dias, d] })}
                          className={cn("h-8 w-11 rounded-md border text-[12px] font-medium", on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground")}>
                          {DIAS_CORTOS[d]}
                        </button>
                      );
                    })}
                  </div>
                </Field>
                {form.tipo === "JORNADA" && (
                  <Field label="Tolerancia (minutos)" hint="Si marca la entrada dentro de estos minutos, no cuenta como tardanza">
                    <Input type="number" min={0} max={120} value={form.tolerancia} onChange={(e) => setForm({ ...form, tolerancia: e.target.value })} />
                  </Field>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
                  <Button type="button" onClick={() => void guardar()} disabled={guardando}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </PageBody>
    </AppShell>
  );
}
