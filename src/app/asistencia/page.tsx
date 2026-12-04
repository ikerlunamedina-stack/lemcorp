"use client";
// Mi asistencia (todos los roles, también el técnico): marcar entrada / salida con ubicación,
// mi horario de la semana (el de mi rol o el mío propio) y mis marcas de los últimos 14 días.
import { useMemo, useState } from "react";
import { CalendarClock, FileCheck, History, Plus } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { PageBody, Panel, StatusPill, type Tono } from "@/components/lem/corp";
import { DialogoJustificar } from "@/components/lem/dialogo-justificar";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { TarjetaAsistencia, URL_ASISTENCIA, horaDe, type RespuestaAsistencia } from "@/components/lem/marcar-asistencia";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import {
  DIAS_CORTOS, ESTADO_JUSTIFICACION, ORDEN_DIAS, TIPO_JUSTIFICACION, diaSemanaDe, duracion, horaPeru, minutosTrabajados, textoBloques,
  type EstadoJustificacion, type TipoJustificacion,
} from "@/lib/personal-meta";

interface Justificacion { id: string; dia: string; tipo: TipoJustificacion; motivo: string; estado: EstadoJustificacion; revisadoPor: string | null; respuesta: string | null }
const TONO_JUST: Record<EstadoJustificacion, Tono> = { PENDIENTE: "warn", APROBADA: "ok", RECHAZADA: "danger" };
import { cn } from "@/lib/utils";

const fechaCorta = (dia: string) => {
  const [, m, d] = dia.split("-").map(Number);
  return `${DIAS_CORTOS[diaSemanaDe(dia)]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
};

export default function MiAsistenciaPage() {
  const { datos } = useDatos<RespuestaAsistencia>(URL_ASISTENCIA);
  const just = useDatos<{ ok: boolean; justificaciones: Justificacion[] }>("/api/v1/justificaciones");
  const justificaciones = useMemo(() => just.datos?.justificaciones ?? [], [just.datos]);
  const [justificar, setJustificar] = useState<{ dia: string; tipo: TipoJustificacion } | null>(null);
  const retirar = async (j: Justificacion) => {
    if (!confirm("¿Retirar esta justificación?")) return;
    const r = await fetch(`/api/v1/justificaciones?id=${encodeURIComponent(j.id)}`, { method: "DELETE" }).then((x) => x.json()).catch(() => ({ ok: false }));
    if (!r.ok) { toast({ title: "No se pudo retirar", description: r.error, variant: "destructive" }); return; }
    olvidarDatos("/api/v1/justificaciones");
    just.recargar();
  };

  const dias = useMemo(() => {
    const grupos = new Map<string, NonNullable<typeof datos>["marcas"]>();
    for (const m of datos?.marcas ?? []) grupos.set(m.dia, [...(grupos.get(m.dia) ?? []), m]);
    return [...grupos.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([dia, ms]) => {
      const orden = [...ms].sort((a, b) => a.fecha.localeCompare(b.fecha));
      const entrada = orden.find((m) => m.tipo === "ENTRADA");
      const salida = orden.at(-1)?.tipo === "SALIDA" ? orden.at(-1) : undefined;
      const min = minutosTrabajados(orden.map((m) => ({ tipo: m.tipo, minutos: horaPeru(new Date(m.fecha)).minutos })));
      return { dia, entrada, salida, min, tarde: entrada?.minutosTarde ?? 0, sinUbicacion: orden.some((m) => m.lat == null) };
    });
  }, [datos]);

  return (
    <AppShell>
      <PageBody className="mx-auto max-w-5xl">
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Personal</p>
          <h1 className="text-[18px] font-bold tracking-tight">Mi asistencia</h1>
          <p className="text-[12px] text-muted-foreground">Marca tu entrada al empezar y tu salida al terminar. Se guarda la hora y el lugar donde marcaste.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <TarjetaAsistencia />

          <Panel title={<><CalendarClock className="h-3.5 w-3.5" /> Mi horario de la semana</>}
            info={datos?.horarioPropio ? "Tienes un horario propio, distinto al de tu rol" : "Es el horario de tu rol; lo arma el administrador o logística"}>
            {!datos ? <div className="h-40 animate-pulse rounded bg-muted" /> : datos.semana.every((d) => !d.jornada.length && !d.despacho.length && !d.refrigerio.length) ? (
              <p className="py-6 text-center text-[12.5px] text-muted-foreground">Aún no te han puesto horario. Igual puedes marcar tu asistencia.</p>
            ) : (
              <ul className="divide-y divide-border">
                {ORDEN_DIAS.map((d) => {
                  const h = datos.semana[d];
                  const hoy = d === datos.ahora.diaSemana;
                  return (
                    <li key={d} className={cn("flex items-start gap-3 py-2 text-[12.5px]", hoy && "font-medium")}>
                      <span className={cn("w-10 shrink-0", hoy ? "text-primary" : "text-muted-foreground")}>{DIAS_CORTOS[d]}</span>
                      {h.jornada.length || h.despacho.length || h.refrigerio.length ? (
                        <span className="flex flex-wrap gap-x-3 gap-y-0.5">
                          {h.jornada.length > 0 && <span>{textoBloques(h.jornada)}</span>}
                          {h.despacho.length > 0 && <span className="text-muted-foreground">Despacho {textoBloques(h.despacho)}</span>}
                          {h.refrigerio.length > 0 && <span className="text-muted-foreground">Refrigerio {textoBloques(h.refrigerio)}</span>}
                        </span>
                      ) : <span className="text-muted-foreground">Libre</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <Panel className="mt-4" title={<><History className="h-3.5 w-3.5" /> Mis últimos 14 días</>} flush>
          {!dias.length ? (
            <p className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">Todavía no tienes marcas.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 sm:px-4 font-semibold">Día</th>
                    <th className="px-3 py-2 sm:px-4 font-semibold">Entrada</th>
                    <th className="px-3 py-2 sm:px-4 font-semibold">Salida</th>
                    <th className="hidden px-3 py-2 sm:px-4 font-semibold sm:table-cell">Horas</th>
                    <th className="px-3 py-2 sm:px-4 font-semibold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {dias.map((d) => (
                    <tr key={d.dia} className="border-b border-border last:border-0">
                      <td className="whitespace-nowrap px-3 py-2 sm:px-4">{fechaCorta(d.dia)}</td>
                      <td className="px-3 py-2 sm:px-4 tabular-nums">{d.entrada ? horaDe(d.entrada.fecha) : "—"}</td>
                      <td className="px-3 py-2 sm:px-4 tabular-nums">{d.salida ? horaDe(d.salida.fecha) : "—"}</td>
                      <td className="hidden px-3 py-2 sm:px-4 tabular-nums sm:table-cell">{d.min ? duracion(d.min) : "—"}</td>
                      <td className="px-3 py-2 sm:px-4">
                        <span className="flex flex-wrap gap-1">
                          {d.tarde > 0 ? <StatusPill tone="warn">{duracion(d.tarde)} tarde</StatusPill> : d.entrada?.minutosTarde === 0 ? <StatusPill tone="ok">A tiempo</StatusPill> : null}
                          {!d.salida && d.dia !== datos?.ahora.dia && <StatusPill tone="danger">Sin salida</StatusPill>}
                          {d.sinUbicacion && <StatusPill>Sin ubicación</StatusPill>}
                          {justificaciones.filter((j) => j.dia === d.dia).map((j) => <StatusPill key={j.id} tone={TONO_JUST[j.estado]}>Justificación {ESTADO_JUSTIFICACION[j.estado].toLowerCase()}</StatusPill>)}
                        </span>
                        {(d.tarde > 0 || (!d.salida && d.dia !== datos?.ahora.dia)) && !justificaciones.some((j) => j.dia === d.dia && j.estado !== "RECHAZADA") && (
                          <Button type="button" size="sm" variant="outline" className="mt-1.5 h-7" onClick={() => setJustificar({ dia: d.dia, tipo: d.tarde > 0 ? "TARDANZA" : "OLVIDO_MARCA" })}>Justificar</Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel className="mt-4" flush title={<><FileCheck className="h-3.5 w-3.5" /> Mis justificaciones</>}
          actions={<Button type="button" size="sm" variant="ghost" onClick={() => setJustificar({ dia: horaPeru().dia, tipo: "FALTA" })}><Plus className="h-3.5 w-3.5" /> Justificar un día</Button>}>
          {!justificaciones.length ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">Si llegaste tarde, faltaste o te olvidaste de marcar, justifícalo aquí. Logística lo revisa.</p>
          ) : (
            <ul className="divide-y divide-border">
              {justificaciones.map((j) => (
                <li key={j.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 sm:px-4.5 text-[12.5px]">
                  <div className="min-w-0 flex-1">
                    <p><b>{TIPO_JUSTIFICACION[j.tipo]}</b> · {fechaCorta(j.dia)}</p>
                    <p className="text-muted-foreground">{j.motivo}</p>
                    {j.respuesta && <p className="mt-0.5 text-[11.5px] text-muted-foreground">Respuesta de {j.revisadoPor ?? "logística"}: &ldquo;{j.respuesta}&rdquo;</p>}
                  </div>
                  <span className="flex items-center gap-2">
                    <StatusPill tone={TONO_JUST[j.estado]}>{ESTADO_JUSTIFICACION[j.estado]}</StatusPill>
                    {j.estado === "PENDIENTE" && <button type="button" className="text-[11.5px] text-muted-foreground underline" onClick={() => void retirar(j)}>Retirar</button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {justificar && (
          <DialogoJustificar key={`${justificar.dia}-${justificar.tipo}`} abierto onCerrar={() => setJustificar(null)} onListo={just.recargar}
            diaInicial={justificar.dia} tipoInicial={justificar.tipo} />
        )}
      </PageBody>
    </AppShell>
  );
}
