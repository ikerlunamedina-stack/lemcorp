"use client";

import { useMemo, useState, useEffect, useSyncExternalStore } from "react";
import { BellRing, Pencil, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  type DiaSemana,
  type TipoHorario,
  DIA_SEMANA_META,
  TIPO_HORARIO_META,
  type Horario,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { PageBody, StatusPill } from "@/components/lem/corp";
import { useConfirm } from "@/components/lem/use-confirm";
import { isAudioUnlocked, onAudioUnlock, unlockAudioManually, playAlarmaHorario } from "@/lib/alarma";
import { pedirPermisoAvisos, permisoAvisos, suscribirPermisoAvisos } from "@/lib/avisos-sistema";

const ICON_PROPS = { strokeWidth: 1.5 } as const;

const DIAS_ORDEN: DiaSemana[] = [
  "lunes",
  "martes",
  "miercoles",
  "jueves",
  "viernes",
  "sabado",
  "domingo",
];

/** Convierte "14:30" → "2:30 PM" */
function a12h(hora24: string): string {
  if (!hora24) return "";
  const [h, m] = hora24.split(":").map((x) => parseInt(x, 10));
  if (isNaN(h)) return hora24;
  const periodo = h >= 12 ? "PM" : "AM";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m || 0).padStart(2, "0")} ${periodo}`;
}

/** Convierte "2:30 PM" → "14:30" para el input type=time */
function a24h(hora12: string): string {
  if (!hora12) return "";
  const match = hora12.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return hora12;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const periodo = match[3].toUpperCase();
  if (periodo === "PM" && h !== 12) h += 12;
  if (periodo === "AM" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function hoyDiaSemana(): DiaSemana {
  const dias = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  return dias[new Date().getDay()] as DiaSemana;
}

function ahora24h(): string {
  const d = new Date();
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

export function HorarioView() {
  const { confirm, ConfirmDialog } = useConfirm();
  const horario = useStore((s) => s.horario);
  const addHorarioItem = useStore((s) => s.addHorarioItem);
  const updateHorarioItem = useStore((s) => s.updateHorarioItem);
  const deleteHorarioItem = useStore((s) => s.deleteHorarioItem);
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dia, setDia] = useState<DiaSemana>("lunes");
  const [horaInicio, setHoraInicio] = useState("08:00");
  const [horaFin, setHoraFin] = useState("09:00");
  const [actividad, setActividad] = useState("");
  const [tipo, setTipo] = useState<TipoHorario>("despacho");

  // Refresca "En curso" / "Terminada" cada 30 s
  const [pulseKey, setPulseKey] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setPulseKey((k) => k + 1), 30000);
    return () => clearInterval(id);
  }, []);

  // Permiso para avisos del sistema (alarma cuando estás en otra ventana o programa)
  const permisoSistema = useSyncExternalStore(suscribirPermisoAvisos, permisoAvisos, () => "no-soportado" as const);
  // Suena a los 5 s: da tiempo a cambiar de ventana para ver también el aviso del sistema
  const [probando, setProbando] = useState(false);
  const probarAlarma = () => {
    unlockAudioManually();
    setProbando(true);
    setTimeout(() => { setProbando(false); window.dispatchEvent(new Event("pirwa-probar-alarma")); }, 5000);
  };

  // ¿El navegador ya deja sonar la alarma? (hace falta un clic en la página)
  const [audioUnlocked, setAudioUnlocked] = useState(() => isAudioUnlocked());
  useEffect(() => {
    return onAudioUnlock(() => setAudioUnlocked(true));
  }, []);
  const activarAlarma = () => {
    unlockAudioManually();
    void playAlarmaHorario(); // un toque del tono para confirmar que suena
    void pedirPermisoAvisos(); // y permiso para avisar también fuera de Pirwa
  };

  // Estado UI para la pestaña de día seleccionada
  const [selectedDia, setSelectedDia] = useState<DiaSemana>(() => hoyDiaSemana());

  const hoy = hoyDiaSemana();
  const ahora = ahora24h();

  // Agrupar por día y ordenar por horaInicio
  const porDia = useMemo(() => {
    const map: Record<DiaSemana, Horario[]> = {
      lunes: [], martes: [], miercoles: [], jueves: [],
      viernes: [], sabado: [], domingo: [],
    };
    for (const h of horario) {
      if (map[h.dia]) map[h.dia].push(h);
    }
    for (const d of DIAS_ORDEN) {
      map[d].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
    }
    return map;
  }, [horario]);

  const resetForm = () => {
    setDia(selectedDia); // la actividad nueva va al día que estás mirando
    setHoraInicio("08:00");
    setHoraFin("09:00");
    setActividad("");
    setTipo("despacho");
    setEditingId(null);
  };

  const openCreate = () => {
    resetForm();
    setOpen(true);
  };

  const openEdit = (h: Horario) => {
    setEditingId(h.id);
    setDia(h.dia);
    setHoraInicio(h.horaInicio);
    setHoraFin(h.horaFin);
    setActividad(h.actividad);
    setTipo(h.tipo);
    setOpen(true);
  };

  const handleSave = () => {
    const act = actividad.trim();
    if (!act) {
      toast({ title: "Falta el nombre", description: "Escribe la actividad.", variant: "destructive" });
      return;
    }
    if (horaInicio >= horaFin) {
      toast({ title: "Horas inválidas", description: "La hora de inicio debe ser menor que la de fin.", variant: "destructive" });
      return;
    }
    if (editingId) {
      updateHorarioItem(editingId, { dia, horaInicio, horaFin, actividad: act, tipo });
      toast({ title: "Actividad actualizada", description: `${DIA_SEMANA_META[dia].label} · ${a12h(horaInicio)} – ${a12h(horaFin)} · ${act}` });
    } else {
      addHorarioItem({ dia, horaInicio, horaFin, actividad: act, tipo });
      toast({ title: "Actividad agregada", description: `${DIA_SEMANA_META[dia].label} · ${a12h(horaInicio)} – ${a12h(horaFin)} · ${act}` });
    }
    resetForm();
    setOpen(false);
  };

  const handleDelete = async (id: string, label: string) => {
    const ok = await confirm({
      title: "Eliminar actividad del horario",
      description: `¿Eliminar "${label}"?`,
    });
    if (ok) {
      deleteHorarioItem(id);
      toast({ title: "Actividad eliminada", description: label });
    }
  };

  // Re-render trigger (5s)
  void pulseKey;

  const itemsSelected = porDia[selectedDia];
  const esSelectedHoy = selectedDia === hoy;

  return (
    <PageBody>
      {/* Cabecera: igual que las demás pantallas (etiqueta, título, acciones a la derecha) */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Herramientas</p>
          <h1 className="text-[18px] font-bold tracking-tight">Horario del almacén</h1>
          {/* Estado de la alarma en una sola línea (sin banners) */}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className={cn("h-1.5 w-1.5 rounded-full", audioUnlocked ? "bg-ok" : "bg-muted-foreground/50")} />
              {audioUnlocked ? "Alarma activa: suena 1 minuto al empezar cada actividad" : "La alarma necesita un clic para sonar en este navegador"}
            </span>
            {!audioUnlocked && (
              <button type="button" onClick={activarAlarma} className="font-medium text-primary hover:underline">Activar</button>
            )}
            {audioUnlocked && permisoSistema === "default" && (
              <>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={() => void pedirPermisoAvisos()} className="font-medium text-primary hover:underline">Avisarme también fuera de Pirwa</button>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={probarAlarma} disabled={probando}>
            <BellRing className="h-4 w-4" {...ICON_PROPS} /> {probando ? "Sonará en 5 s…" : "Probar alarma"}
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" {...ICON_PROPS} /> Nueva actividad
          </Button>
        </div>
      </div>

      {/* Semana: un solo panel con los días arriba y las actividades del día elegido */}
      <section className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex overflow-x-auto overflow-y-hidden border-b border-border px-2 [scrollbar-width:none]" role="tablist" aria-label="Días de la semana">
          {DIAS_ORDEN.map((d) => {
            const count = porDia[d].length;
            const activo = selectedDia === d;
            return (
              <button
                key={d} type="button" role="tab" aria-selected={activo} onClick={() => setSelectedDia(d)}
                className={cn(
                  "relative -mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-[12.5px] font-medium transition-colors",
                  activo ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {DIA_SEMANA_META[d].label}
                {d === hoy && <span className="rounded bg-accent px-1 text-[10px] font-semibold text-muted-foreground">Hoy</span>}
                {count > 0 && <span className="text-[11px] font-normal tabular-nums text-muted-foreground">{count}</span>}
              </button>
            );
          })}
        </div>

        {itemsSelected.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-[13px] text-muted-foreground">
              {horario.length === 0 ? "Todavía no hay actividades en el horario." : `Sin actividades el ${DIA_SEMANA_META[selectedDia].label.toLowerCase()}.`}
            </p>
            <button type="button" onClick={openCreate} className="mt-2 text-[13px] font-medium text-primary hover:underline">
              Agregar actividad
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {itemsSelected.map((h) => {
              const ocurriendo = esSelectedHoy && ahora >= h.horaInicio && ahora < h.horaFin;
              const pasado = esSelectedHoy && ahora >= h.horaFin;
              return (
                <li key={h.id} className={cn("group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/40", ocurriendo && "bg-accent/40")}>
                  <span className={cn("w-[150px] shrink-0 text-[12.5px] tabular-nums", pasado ? "text-muted-foreground" : "text-foreground")}>
                    {a12h(h.horaInicio)} – {a12h(h.horaFin)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-[13px] font-medium", pasado && "text-muted-foreground")}>{h.actividad}</p>
                    <p className="text-[11.5px] text-muted-foreground">{TIPO_HORARIO_META[h.tipo].label}</p>
                  </div>
                  {ocurriendo && <StatusPill tone="info">En curso</StatusPill>}
                  {pasado && <span className="text-[11.5px] text-muted-foreground">Terminada</span>}
                  <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                    <button
                      type="button" onClick={() => openEdit(h)} aria-label={`Editar ${h.actividad}`}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="h-3.5 w-3.5" {...ICON_PROPS} />
                    </button>
                    <button
                      type="button" aria-label={`Eliminar ${h.actividad}`}
                      onClick={() => handleDelete(h.id, `${DIA_SEMANA_META[selectedDia].label} ${a12h(h.horaInicio)} · ${h.actividad}`)}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" {...ICON_PROPS} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Crear / editar */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-0 p-0 sm:max-w-md">
          <DialogHeader className="border-b border-border px-5 py-4 text-left">
            <DialogTitle className="text-[15px] font-semibold">{editingId ? "Editar actividad" : "Nueva actividad"}</DialogTitle>
            <DialogDescription className="text-[12px]">Al llegar la hora de inicio suena la alarma en las computadoras con Pirwa abierto.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 px-5 py-4">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Actividad</Label>
              <Input
                value={actividad} onChange={(e) => setActividad(e.target.value)} placeholder="Ej.: Despacho a cuadrillas"
                className="h-9" onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }} autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Día</Label>
                <Select value={dia} onValueChange={(v) => setDia(v as DiaSemana)}>
                  <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DIAS_ORDEN.map((d) => <SelectItem key={d} value={d}>{DIA_SEMANA_META[d].label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Tipo</Label>
                <Select value={tipo} onValueChange={(v) => setTipo(v as TipoHorario)}>
                  <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(TIPO_HORARIO_META) as TipoHorario[]).map((t) => <SelectItem key={t} value={t}>{TIPO_HORARIO_META[t].label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Inicio</Label>
                <Input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className="h-9" />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Fin</Label>
                <Input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className="h-9" />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border bg-muted/30 px-5 py-3">
            <DialogClose asChild><Button variant="outline" size="sm">Cancelar</Button></DialogClose>
            <Button size="sm" onClick={handleSave}>{editingId ? "Guardar cambios" : "Agregar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {ConfirmDialog}
    </PageBody>
  );
}
