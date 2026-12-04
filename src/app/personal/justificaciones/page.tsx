"use client";
// Justificaciones (ADMIN y logística): tardanzas, faltas, salidas tempranas y olvidos de marca que el equipo justificó.
// Aprobar o rechazar (con respuesta), volver a revisar, y registrar una a nombre de alguien (queda aprobada).
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, FileCheck, Loader2, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DialogoJustificar } from "@/components/lem/dialogo-justificar";
import { DataTable, Field, PageBody, StatusPill, type Columna, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { ROL_USUARIO_META, type RolUsuario } from "@/lib/auth-shared";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { DIAS_CORTOS, ESTADO_JUSTIFICACION, TIPO_JUSTIFICACION, diaSemanaDe, type EstadoJustificacion, type TipoJustificacion } from "@/lib/personal-meta";
import { cn } from "@/lib/utils";

interface Justificacion {
  id: string; usuarioId: string; persona: string; personaRol: RolUsuario | null; dia: string; tipo: TipoJustificacion; motivo: string;
  estado: EstadoJustificacion; revisadoPor: string | null; revisadoEn: string | null; respuesta: string | null; createdAt: string;
}
interface Respuesta { ok: boolean; error?: string; justificaciones: Justificacion[]; personas?: { id: string; nombre: string }[] }

const URL = "/api/v1/justificaciones?todas=1";
const TONO: Record<EstadoJustificacion, Tono> = { PENDIENTE: "warn", APROBADA: "ok", RECHAZADA: "danger" };
const fechaDia = (dia: string) => `${DIAS_CORTOS[diaSemanaDe(dia)]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });

export default function JustificacionesPage() {
  const { usuario } = useAuth();
  const puede = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const { datos, error, cargando, recargar } = useDatos<Respuesta>(puede ? URL : null);
  const [estado, setEstado] = useState<"" | EstadoJustificacion>("PENDIENTE");
  const [registrar, setRegistrar] = useState(false);
  const [rechazar, setRechazar] = useState<Justificacion | null>(null);
  const [respuesta, setRespuesta] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const todas = useMemo(() => datos?.justificaciones ?? [], [datos]);
  const filas = todas.filter((j) => !estado || j.estado === estado);
  const pendientes = todas.filter((j) => j.estado === "PENDIENTE").length;

  const llamar = async (j: Justificacion, metodo: "PATCH" | "DELETE", cuerpo?: Record<string, unknown>, mensaje?: string) => {
    setOcupado(j.id);
    try {
      const r = await fetch("/api/v1/justificaciones" + (metodo === "DELETE" ? `?id=${encodeURIComponent(j.id)}` : ""), {
        method: metodo, headers: { "Content-Type": "application/json" }, body: cuerpo ? JSON.stringify({ id: j.id, ...cuerpo }) : undefined,
      });
      const x = await r.json();
      if (!x.ok) throw new Error(x.error ?? "No se pudo");
      toast({ title: mensaje ?? "Listo", description: `${j.persona} · ${TIPO_JUSTIFICACION[j.tipo]} del ${fechaDia(j.dia)}` });
      olvidarDatos("/api/v1/justificaciones");
      olvidarDatos("/api/v1/personal");
      olvidarDatos("/api/v1/avisos");
      recargar();
    } catch (e) {
      toast({ title: "No se pudo", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setOcupado(null);
    }
  };

  const columnas: Columna<Justificacion>[] = [
    { id: "dia", header: "Día", sortValue: (j) => j.dia, exportValue: (j) => j.dia, cell: (j) => <span className="whitespace-nowrap">{fechaDia(j.dia)}</span> },
    {
      id: "persona", header: "Persona", hideable: false, sortValue: (j) => j.persona,
      cell: (j) => <div><p className="font-medium">{j.persona}</p>{j.personaRol && <p className="text-[11.5px] text-muted-foreground">{ROL_USUARIO_META[j.personaRol].label}</p>}</div>,
    },
    { id: "tipo", header: "Qué", sortValue: (j) => TIPO_JUSTIFICACION[j.tipo], cell: (j) => TIPO_JUSTIFICACION[j.tipo] },
    { id: "motivo", header: "Motivo", sortValue: (j) => j.motivo, cell: (j) => <span className="block max-w-[340px] whitespace-pre-line text-[12.5px]">{j.motivo}</span> },
    {
      id: "estado", header: "Estado", sortValue: (j) => ESTADO_JUSTIFICACION[j.estado],
      exportValue: (j) => `${ESTADO_JUSTIFICACION[j.estado]}${j.revisadoPor ? ` por ${j.revisadoPor}` : ""}${j.respuesta ? ` · ${j.respuesta}` : ""}`,
      cell: (j) => (
        <div>
          <StatusPill tone={TONO[j.estado]}>{ESTADO_JUSTIFICACION[j.estado]}</StatusPill>
          {j.revisadoPor && <p className="mt-1 text-[11px] text-muted-foreground">{j.revisadoPor}{j.revisadoEn ? ` · ${fechaHora(j.revisadoEn)}` : ""}</p>}
          {j.respuesta && <p className="text-[11px] text-muted-foreground">&ldquo;{j.respuesta}&rdquo;</p>}
        </div>
      ),
    },
    { id: "enviada", header: "Enviada", hidden: true, sortValue: (j) => j.createdAt, exportValue: (j) => fechaHora(j.createdAt), cell: (j) => <span className="text-muted-foreground">{fechaHora(j.createdAt)}</span> },
    {
      id: "acciones", header: "", hideable: false, align: "right",
      cell: (j) => {
        const propia = j.usuarioId === usuario?.id && usuario?.rol !== "ADMIN";
        if (ocupado === j.id) return <Loader2 className="ml-auto h-4 w-4 animate-spin" />;
        return (
          <div className="flex justify-end gap-1">
            {j.estado === "PENDIENTE" && !propia && (
              <>
                <Button type="button" size="sm" onClick={() => void llamar(j, "PATCH", { estado: "APROBADA" }, "Justificación aprobada")}><Check className="h-3.5 w-3.5" /> Aprobar</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => { setRechazar(j); setRespuesta(""); }}><X className="h-3.5 w-3.5" /> Rechazar</Button>
              </>
            )}
            {j.estado !== "PENDIENTE" && !propia && (
              <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Volver a revisar" onClick={() => void llamar(j, "PATCH", { estado: "PENDIENTE" }, "Vuelve a estar por revisar")}><RotateCcw className="h-3.5 w-3.5" /></Button>
            )}
            <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title="Borrar"
              onClick={() => { if (confirm("¿Borrar esta justificación?")) void llamar(j, "DELETE", undefined, "Justificación borrada"); }}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Personal</p>
            <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight"><FileCheck className="h-5 w-5 text-muted-foreground" /> Justificaciones</h1>
            <p className="text-[12px] text-muted-foreground">Tardanzas, faltas y salidas tempranas que tu equipo justificó. Una falta o tardanza aprobada sale como &quot;Justificada&quot; en la <Link href="/personal" className="underline">asistencia</Link>.</p>
          </div>
          {puede && <Button type="button" onClick={() => setRegistrar(true)}><Plus className="h-4 w-4" /> Registrar justificación</Button>}
        </div>

        {usuario && !puede ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">Las justificaciones las revisan el administrador y logística. Para justificar un día tuyo, entra a <Link href="/asistencia" className="text-primary underline">Mi asistencia</Link>.</p>
        ) : (
          <>
            {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
            <DataTable
              columns={columnas} rows={filas} getRowId={(j) => j.id} loading={cargando} exportar="justificaciones"
              defaultSort={{ id: "dia", dir: "desc" }}
              emptyMessage={estado === "PENDIENTE" ? "No hay justificaciones por revisar." : "No hay justificaciones."}
              search={{ placeholder: "Buscar persona o motivo…", match: (j, q) => `${j.persona} ${j.motivo}`.toLowerCase().includes(q) }}
              toolbar={
                <div className="flex rounded-md border border-border p-0.5">
                  {([["PENDIENTE", `Por revisar${pendientes ? ` (${pendientes})` : ""}`], ["APROBADA", "Aprobadas"], ["RECHAZADA", "Rechazadas"], ["", "Todas"]] as const).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setEstado(k)}
                      className={cn("h-7 rounded px-2.5 text-[12px] font-medium", estado === k ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
                      {l}
                    </button>
                  ))}
                </div>
              }
            />
            <p className="mt-2 text-[11.5px] text-muted-foreground">Se muestran las por revisar y las de los últimos 90 días. Cada decisión queda en el Historial de cambios.</p>
          </>
        )}

        <DialogoJustificar abierto={registrar} onCerrar={() => setRegistrar(false)} onListo={recargar} personas={datos?.personas?.filter((p) => p.id !== usuario?.id)} />

        <Dialog open={!!rechazar} onOpenChange={(o) => !o && setRechazar(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Rechazar justificación</DialogTitle>
              <DialogDescription>{rechazar ? `${rechazar.persona} · ${TIPO_JUSTIFICACION[rechazar.tipo]} del ${fechaDia(rechazar.dia)}` : ""}</DialogDescription>
            </DialogHeader>
            <Field label="Por qué la rechazas" hint="La persona lo verá en Mi asistencia">
              <Textarea rows={3} maxLength={500} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRechazar(null)}>Cancelar</Button>
              <Button type="button" variant="destructive" disabled={!respuesta.trim()}
                onClick={() => { const j = rechazar!; setRechazar(null); void llamar(j, "PATCH", { estado: "RECHAZADA", respuesta }, "Justificación rechazada"); }}>
                Rechazar
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </PageBody>
    </AppShell>
  );
}
