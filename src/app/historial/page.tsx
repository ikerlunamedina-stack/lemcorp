"use client";
// Historial de cambios (ADMIN y logística): quién creó, aprobó, validó, canceló o cambió algo, y cuándo.
// Filtros por periodo, tipo de registro y persona; búsqueda y exportar a Excel.
import { useMemo, useState } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, PageBody, StatusPill, selectCorp, type Columna, type Tono } from "@/components/lem/corp";
import { useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

interface Registro { id: string; createdAt: string; usuario: string; usuarioId: string | null; accion: string; entidad: string; entidadId: string | null; referencia: string | null; detalle: string | null }

const PERIODOS = [
  { dias: 1, label: "Hoy" },
  { dias: 7, label: "7 días" },
  { dias: 30, label: "30 días" },
  { dias: 0, label: "Todo" },
];
/** Color según lo que se hizo (sobrio: solo resalta lo que mueve stock o quita algo) */
const tonoAccion = (a: string): Tono =>
  /Validó|Liquidó|Confirmó/.test(a) ? "ok" : /Canceló|Borró|Desactivó|Suspendió/.test(a) ? "danger" : /Aprobó|Envió|Invitó|Dio de alta/.test(a) ? "info" : "neutral";
/** Enlace al registro cuando se puede abrir */
const enlace = (r: Registro) => {
  if (!r.entidadId) return null;
  const base = { "Recepción": "/recepciones", "Transferencia": "/transferencias", "Salida": "/salidas", SOT: "/liquidaciones" }[r.entidad];
  return base ? `${base}/${r.entidadId}` : null;
};
const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function HistorialPage() {
  const { usuario } = useAuth();
  const puede = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const [dias, setDias] = useState(7);
  const [entidad, setEntidad] = useState("");
  const [persona, setPersona] = useState("");
  const { datos, error, cargando } = useDatos<{ ok: boolean; error?: string; registros: Registro[] }>(puede ? `/api/v1/historial?dias=${dias}` : null);
  const registros = useMemo(() => datos?.registros ?? [], [datos]);
  const entidades = useMemo(() => [...new Set(registros.map((r) => r.entidad))].sort(), [registros]);
  const personas = useMemo(() => [...new Set(registros.map((r) => r.usuario))].sort(), [registros]);
  const filas = registros.filter((r) => (!entidad || r.entidad === entidad) && (!persona || r.usuario === persona));

  const columnas: Columna<Registro>[] = [
    { id: "fecha", header: "Fecha", hideable: false, sortValue: (r) => r.createdAt, exportValue: (r) => fechaHora(r.createdAt), cell: (r) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{fechaHora(r.createdAt)}</span> },
    { id: "usuario", header: "Quién", sortValue: (r) => r.usuario, cell: (r) => <span className="font-medium">{r.usuario}</span> },
    { id: "accion", header: "Qué hizo", sortValue: (r) => r.accion, cell: (r) => <StatusPill tone={tonoAccion(r.accion)}>{r.accion}</StatusPill> },
    { id: "entidad", header: "En", sortValue: (r) => r.entidad, cell: (r) => r.entidad },
    {
      id: "ref", header: "Referencia", sortValue: (r) => r.referencia ?? "",
      cell: (r) => { const h = enlace(r); return r.referencia ? (h ? <Link href={h} className="font-mono text-[12.5px] text-primary hover:underline">{r.referencia}</Link> : <span className="text-[12.5px]">{r.referencia}</span>) : <span className="text-muted-foreground">—</span>; },
    },
    { id: "detalle", header: "Detalle", sortValue: (r) => r.detalle ?? "", cell: (r) => <span className="text-[12.5px] text-muted-foreground">{r.detalle ?? ""}</span> },
  ];

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Administración</p>
          <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight"><History className="h-5 w-5 text-muted-foreground" /> Historial de cambios</h1>
          <p className="text-[12px] text-muted-foreground">Quién creó, aprobó, validó, canceló o cambió algo en tu empresa, y cuándo.</p>
        </div>
        {usuario && !puede ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">El historial lo ven el administrador y logística.</p>
        ) : (
          <>
            {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
            <DataTable
              columns={columnas} rows={filas} getRowId={(r) => r.id} loading={cargando} dense exportar="historial-de-cambios"
              defaultSort={{ id: "fecha", dir: "desc" }} emptyMessage="No hay registros en este periodo."
              search={{ placeholder: "Buscar persona, referencia o detalle…", match: (r, q) => `${r.usuario} ${r.accion} ${r.entidad} ${r.referencia ?? ""} ${r.detalle ?? ""}`.toLowerCase().includes(q) }}
              toolbar={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-md border border-border p-0.5">
                    {PERIODOS.map((p) => (
                      <button key={p.dias} type="button" onClick={() => setDias(p.dias)}
                        className={cn("h-7 rounded px-2.5 text-[12px] font-medium transition-colors", dias === p.dias ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <select className={cn(selectCorp, "h-8 w-40")} value={entidad} onChange={(e) => setEntidad(e.target.value)} aria-label="Tipo">
                    <option value="">Todo tipo</option>
                    {entidades.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                  <select className={cn(selectCorp, "h-8 w-44")} value={persona} onChange={(e) => setPersona(e.target.value)} aria-label="Persona">
                    <option value="">Todas las personas</option>
                    {personas.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
              }
            />
            <p className="mt-2 text-[11.5px] text-muted-foreground">Se registra desde el 30/11/2026. Se muestran hasta 1.000 registros del periodo.</p>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}
