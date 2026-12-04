"use client";
// Asistencia del equipo (ADMIN y logística): quién marcó hoy, tardanzas, horas trabajadas y dónde marcó.
// Periodo: hoy / 7 días / este mes / fechas. Exporta a Excel. Las horas son de Perú.
import { useMemo, useState } from "react";
import Link from "next/link";
import { AlarmClock, Clock, FileCheck, MapPin, UserCheck, UserX, Users } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, KpiCard, PageBody, StatusPill, selectCorp, type Columna, type Tono } from "@/components/lem/corp";
import { horaDe } from "@/components/lem/marcar-asistencia";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROL_USUARIO_META, type RolUsuario } from "@/lib/auth-shared";
import { useDatos } from "@/lib/hooks/use-datos";
import { DIAS_CORTOS, diaSemanaDe, duracion, enlaceMapa, horaPeru } from "@/lib/personal-meta";
import { cn } from "@/lib/utils";

type Estado = "PRESENTE" | "TARDE" | "FALTA" | "SIN_MARCAR" | "TRABAJO_EXTRA" | "JUSTIFICADA";
interface Punto { lat: number; lng: number; precision: number | null }
interface Fila {
  id: string; usuarioId: string; nombre: string; usuario: string; rol: RolUsuario; rolNombre: string | null; almacen: string | null; dia: string;
  horario: string | null; entrada: string | null; salida: string | null; enTurno: boolean;
  minutosTarde: number; minutosSalioAntes: number; minutosTrabajados: number; marcas: number;
  ubicacionEntrada: Punto | null; ubicacionSalida: Punto | null; estado: Estado; justificacion: string | null;
}
interface Respuesta { ok: boolean; error?: string; desde: string; hasta: string; hoy: string; filas: Fila[] }

const ESTADO: Record<Estado, { label: string; tono: Tono }> = {
  PRESENTE: { label: "A tiempo", tono: "ok" },
  TARDE: { label: "Tarde", tono: "warn" },
  FALTA: { label: "Faltó", tono: "danger" },
  SIN_MARCAR: { label: "Aún no marca", tono: "neutral" },
  TRABAJO_EXTRA: { label: "Fuera de horario", tono: "info" },
  JUSTIFICADA: { label: "Justificada", tono: "primary" },
};

const sumarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const fechaCorta = (dia: string) => `${DIAS_CORTOS[diaSemanaDe(dia)]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

export default function AsistenciaEquipoPage() {
  const { usuario } = useAuth();
  const puede = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const hoy = horaPeru().dia;
  const [periodo, setPeriodo] = useState<"hoy" | "7" | "mes" | "fechas">("hoy");
  const [desdeF, setDesdeF] = useState(sumarDias(hoy, -6));
  const [hastaF, setHastaF] = useState(hoy);
  const [rol, setRol] = useState("");
  const [estado, setEstado] = useState("");

  const rango = periodo === "hoy" ? [hoy, hoy] : periodo === "7" ? [sumarDias(hoy, -6), hoy] : periodo === "mes" ? [`${hoy.slice(0, 8)}01`, hoy] : [desdeF, hastaF];
  const { datos, error, cargando } = useDatos<Respuesta>(puede ? `/api/v1/personal/asistencia?desde=${rango[0]}&hasta=${rango[1]}` : null);
  const filasTodas = useMemo(() => datos?.filas ?? [], [datos]);
  const filas = filasTodas.filter((f) => (!rol || f.rol === rol) && (!estado || f.estado === estado));
  const unDia = rango[0] === rango[1];

  const kpi = useMemo(() => {
    const conHorario = filasTodas.filter((f) => f.horario);
    return {
      presentes: filasTodas.filter((f) => f.estado === "PRESENTE" || f.estado === "TARDE").length,
      tarde: filasTodas.filter((f) => f.estado === "TARDE").length,
      faltas: filasTodas.filter((f) => f.estado === "FALTA" || f.estado === "SIN_MARCAR").length,
      programados: conHorario.length,
      minTarde: filasTodas.reduce((s, f) => s + f.minutosTarde, 0),
      enTurno: filasTodas.filter((f) => f.enTurno && f.dia === hoy).length,
    };
  }, [filasTodas, hoy]);

  const lugar = (p: Punto | null) => p
    ? <a href={enlaceMapa(p.lat, p.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline"><MapPin className="h-3.5 w-3.5" /> Ver{p.precision ? ` (±${p.precision} m)` : ""}</a>
    : <span className="text-muted-foreground">—</span>;

  const columnas: Columna<Fila>[] = [
    ...(!unDia ? [{ id: "dia", header: "Día", sortValue: (f: Fila) => f.dia, exportValue: (f: Fila) => f.dia, cell: (f: Fila) => <span className="whitespace-nowrap">{fechaCorta(f.dia)}</span> }] : []),
    {
      id: "persona", header: "Persona", hideable: false, sortValue: (f) => f.nombre,
      cell: (f) => <div><p className="font-medium">{f.nombre}</p><p className="text-[11.5px] text-muted-foreground">{f.rolNombre ?? ROL_USUARIO_META[f.rol].label}{f.almacen ? ` · ${f.almacen}` : ""}</p></div>,
    },
    { id: "rol", header: "Rol", hidden: true, sortValue: (f) => f.rolNombre ?? ROL_USUARIO_META[f.rol].label, cell: (f) => f.rolNombre ?? ROL_USUARIO_META[f.rol].label },
    { id: "horario", header: "Horario", sortValue: (f) => f.horario ?? "", cell: (f) => <span className="tabular-nums text-muted-foreground">{f.horario ?? "—"}</span> },
    { id: "entrada", header: "Entrada", sortValue: (f) => f.entrada ?? "", exportValue: (f) => (f.entrada ? horaDe(f.entrada) : ""), cell: (f) => <span className="tabular-nums">{f.entrada ? horaDe(f.entrada) : "—"}</span> },
    {
      id: "salida", header: "Salida", sortValue: (f) => f.salida ?? "", exportValue: (f) => (f.salida ? horaDe(f.salida) : ""),
      cell: (f) => f.salida ? <span className="tabular-nums">{horaDe(f.salida)}{f.minutosSalioAntes > 0 && <span className="text-warn"> · {duracion(f.minutosSalioAntes)} antes</span>}</span>
        : f.enTurno ? <StatusPill tone="ok" dot>En turno</StatusPill> : <span className="text-muted-foreground">—</span>,
    },
    { id: "tarde", header: "Tardanza", align: "right", sortValue: (f) => f.minutosTarde, exportValue: (f) => f.minutosTarde, exportHeader: "Tardanza (min)", cell: (f) => f.minutosTarde ? <span className="text-warn">{duracion(f.minutosTarde)}</span> : <span className="text-muted-foreground">—</span> },
    { id: "horas", header: "Horas", align: "right", sortValue: (f) => f.minutosTrabajados, exportValue: (f) => Math.round(f.minutosTrabajados / 6) / 10, exportHeader: "Horas trabajadas", cell: (f) => f.minutosTrabajados ? <span className="tabular-nums">{duracion(f.minutosTrabajados)}</span> : <span className="text-muted-foreground">—</span> },
    { id: "lugarE", header: "Lugar entrada", exportValue: (f) => (f.ubicacionEntrada ? enlaceMapa(f.ubicacionEntrada.lat, f.ubicacionEntrada.lng) : ""), cell: (f) => f.entrada ? lugar(f.ubicacionEntrada) : <span className="text-muted-foreground">—</span> },
    { id: "lugarS", header: "Lugar salida", hidden: true, exportValue: (f) => (f.ubicacionSalida ? enlaceMapa(f.ubicacionSalida.lat, f.ubicacionSalida.lng) : ""), cell: (f) => f.salida ? lugar(f.ubicacionSalida) : <span className="text-muted-foreground">—</span> },
    {
      id: "estado", header: "Estado", sortValue: (f) => ESTADO[f.estado].label,
      exportValue: (f) => `${ESTADO[f.estado].label}${f.justificacion === "PENDIENTE" ? " (justificación por revisar)" : ""}`,
      cell: (f) => (
        <span className="flex flex-wrap gap-1">
          <StatusPill tone={ESTADO[f.estado].tono}>{ESTADO[f.estado].label}</StatusPill>
          {f.justificacion === "PENDIENTE" && <Link href="/personal/justificaciones"><StatusPill tone="warn">Justificación por revisar</StatusPill></Link>}
        </span>
      ),
    },
  ];

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Personal</p>
            <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight"><Users className="h-5 w-5 text-muted-foreground" /> Asistencia del equipo</h1>
            <p className="text-[12px] text-muted-foreground">Quién llegó, a qué hora, con cuánta tardanza, cuántas horas trabajó y desde dónde marcó.</p>
          </div>
          {puede && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><Link href="/personal/justificaciones"><FileCheck className="h-4 w-4" /> Justificaciones</Link></Button>
              <Button asChild variant="outline"><Link href="/personal/horarios"><Clock className="h-4 w-4" /> Horarios por rol</Link></Button>
            </div>
          )}
        </div>

        {usuario && !puede ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">La asistencia del equipo la ven el administrador y logística. <Link href="/asistencia" className="text-primary underline">Ver mi asistencia</Link>.</p>
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard label={unDia ? "Presentes" : "Días presentes"} value={kpi.presentes} icon={UserCheck} accent="ok" sub={kpi.programados ? `de ${kpi.programados} con horario` : "Nadie tiene horario aún"} />
              <KpiCard label="Llegaron tarde" value={kpi.tarde} icon={AlarmClock} accent="warn" sub={kpi.minTarde ? `${duracion(kpi.minTarde)} en total` : "Sin tardanzas"} />
              <KpiCard label={unDia && rango[0] === hoy ? "Faltan / sin marcar" : "Faltas"} value={kpi.faltas} icon={UserX} accent="danger" />
              <KpiCard label="En turno ahora" value={kpi.enTurno} icon={Clock} sub="Marcaron entrada y aún no salen" />
            </div>
            {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
            <DataTable
              columns={columnas} rows={filas} getRowId={(f) => f.id} loading={cargando} dense exportar={`asistencia-${rango[0]}-a-${rango[1]}`}
              defaultSort={unDia ? { id: "persona", dir: "asc" } : { id: "dia", dir: "desc" }}
              emptyMessage={filasTodas.length ? "Nadie con ese filtro." : "Sin marcas ni horarios en este periodo. Arma los horarios en Horarios por rol."}
              search={{ placeholder: "Buscar persona o almacén…", match: (f, q) => `${f.nombre} ${f.usuario} ${f.almacen ?? ""}`.toLowerCase().includes(q) }}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-md border border-border p-0.5">
                    {([["hoy", "Hoy"], ["7", "7 días"], ["mes", "Este mes"], ["fechas", "Fechas"]] as const).map(([k, l]) => (
                      <button key={k} type="button" onClick={() => setPeriodo(k)}
                        className={cn("h-7 rounded px-2.5 text-[12px] font-medium transition-colors", periodo === k ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
                        {l}
                      </button>
                    ))}
                  </div>
                  {periodo === "fechas" && (
                    <>
                      <Input type="date" className="h-8 w-36" value={desdeF} max={hastaF} onChange={(e) => setDesdeF(e.target.value)} aria-label="Desde" />
                      <Input type="date" className="h-8 w-36" value={hastaF} min={desdeF} max={hoy} onChange={(e) => setHastaF(e.target.value)} aria-label="Hasta" />
                    </>
                  )}
                  <select className={cn(selectCorp, "h-8 w-40")} value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Rol">
                    <option value="">Todos los roles</option>
                    {(Object.keys(ROL_USUARIO_META) as RolUsuario[]).map((r) => <option key={r} value={r}>{ROL_USUARIO_META[r].label}</option>)}
                  </select>
                  <select className={cn(selectCorp, "h-8 w-40")} value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
                    <option value="">Todo estado</option>
                    {(Object.keys(ESTADO) as Estado[]).map((e) => <option key={e} value={e}>{ESTADO[e].label}</option>)}
                  </select>
                </div>
              }
            />
            <p className="mt-2 text-[11.5px] text-muted-foreground">
              Horas de Perú. &quot;Ver&quot; abre en el mapa el punto donde marcó (±metros = precisión del GPS). Sin ubicación = no dio permiso o su equipo no tiene GPS.
            </p>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
