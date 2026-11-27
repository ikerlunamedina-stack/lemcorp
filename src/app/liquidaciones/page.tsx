"use client";
// Liquidaciones (por SOT): logística carga las SOT, el técnico las rellena y envía, logística aprueba y valida.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardCheck, Download, ListTree, Loader2, Plus, Smartphone, Upload } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Combo } from "@/components/lem/combo";
import { DataTable, Field, KpiCard, PageBody, PageHeader, StatusPill, selectCorp, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { ESTADO_OT, descargarCsv, fechaDoc, type EstadoOTDoc } from "@/lib/documentos-meta";
import { cn } from "@/lib/utils";

interface OTFila {
  id: string; numero: string; estado: EstadoOTDoc; clienteNombre: string | null; clienteDocumento: string | null; numeroActa: string | null;
  direccion: string | null; fechaAtencion: string | null; enviadaEn: string | null; liquidadaEn: string | null; createdAt: string; usuario: string | null;
  almacenId: string; obra: { nombre: string }; almacen: { nombre: string; codigo: string | null; persona: { nombre: string } | null }; servicio: { nombre: string } | null;
  movimiento: { id: string; referencia: string | null } | null; _count: { materiales: number; retiros: number };
}
interface AlmacenOpt { id: string; nombre: string; codigo: string | null; activo: boolean; persona: { nombre: string } | null }
type Filtro = "TODAS" | EstadoOTDoc;
const FILTROS: Filtro[] = ["TODAS", "PENDIENTE", "LISTA", "LIQUIDADA", "CANCELADA"];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisar = (e: unknown, t = "No se pudo completar") => toast({ title: t, description: e instanceof Error ? e.message : String(e), variant: "destructive" });
const tecnicoDe = (o: OTFila) => o.almacen.persona?.nombre ?? o.almacen.nombre;

export default function LiquidacionesPage() {
  const router = useRouter();
  const { usuario } = useAuth();
  const [ordenes, setOrdenes] = useState<OTFila[] | null>(null);
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [filtro, setFiltro] = useState<Filtro>("TODAS");
  const [tecnico, setTecnico] = useState("");
  const [nueva, setNueva] = useState(false);
  const puedeCrear = !!usuario && (usuario.rol === "ADMIN" || usuario.rol === "SUPERVISOR");

  useEffect(() => {
    api<{ ordenes: OTFila[] }>("/api/v1/ordenes").then((r) => setOrdenes(r.ordenes)).catch((e) => { avisar(e, "No se pudieron cargar las liquidaciones"); setOrdenes([]); });
    api<{ empresas: { obras: { activo: boolean; almacenes: AlmacenOpt[] }[] }[] }>("/api/v1/estructura")
      .then((e) => setAlmacenes((e.empresas[0]?.obras ?? []).flatMap((o) => (o.activo ? o.almacenes.filter((a) => a.activo) : []))))
      .catch(() => { /* el filtro de técnico es opcional */ });
  }, []);

  const deTecnico = useMemo(() => (ordenes ?? []).filter((o) => !tecnico || o.almacenId === tecnico), [ordenes, tecnico]);
  const conteo = useMemo(() => {
    const c: Record<Filtro, number> = { TODAS: 0, PENDIENTE: 0, LISTA: 0, LIQUIDADA: 0, CANCELADA: 0 };
    for (const o of deTecnico) { c.TODAS++; c[o.estado]++; }
    return c;
  }, [deTecnico]);
  const filas = deTecnico.filter((o) => filtro === "TODAS" || o.estado === filtro);
  const tecnicos = useMemo(() => {
    const ids = new Set((ordenes ?? []).map((o) => o.almacenId));
    return almacenes.filter((a) => ids.has(a.id) || a.persona).sort((a, b) => (a.persona?.nombre ?? a.nombre).localeCompare(b.persona?.nombre ?? b.nombre, "es"));
  }, [almacenes, ordenes]);

  const columnas: Columna<OTFila>[] = [
    {
      id: "numero", header: "SOT", hideable: false, sortValue: (o) => o.numero,
      cell: (o) => <Link href={`/liquidaciones/${o.id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[12.5px] font-semibold text-primary hover:underline">{o.numero}</Link>,
    },
    { id: "estado", header: "Estado", sortValue: (o) => o.estado, cell: (o) => <StatusPill tone={ESTADO_OT[o.estado].tone}>{ESTADO_OT[o.estado].label}</StatusPill> },
    { id: "tecnico", header: "Técnico / cuadrilla", sortValue: tecnicoDe, cell: (o) => <span className="block max-w-[200px] truncate">{tecnicoDe(o)}</span> },
    { id: "servicio", header: "Servicio", sortValue: (o) => o.servicio?.nombre ?? "", cell: (o) => o.servicio?.nombre ?? <span className="text-muted-foreground">—</span> },
    { id: "cliente", header: "Cliente", sortValue: (o) => o.clienteNombre ?? "", cell: (o) => <span className="block max-w-[200px] truncate">{o.clienteNombre ?? "—"}</span> },
    { id: "direccion", header: "Dirección", hidden: true, sortValue: (o) => o.direccion ?? "", cell: (o) => <span className="block max-w-[220px] truncate text-muted-foreground">{o.direccion ?? "—"}</span> },
    { id: "acta", header: "Nº acta", hidden: true, sortValue: (o) => o.numeroActa ?? "", cell: (o) => <span className="font-mono text-[12px]">{o.numeroActa ?? "—"}</span> },
    { id: "inst", header: "Instalado", align: "right", sortValue: (o) => o._count.materiales, cell: (o) => o._count.materiales || <span className="text-muted-foreground">—</span> },
    { id: "ret", header: "Retirado", align: "right", sortValue: (o) => o._count.retiros, cell: (o) => o._count.retiros || <span className="text-muted-foreground">—</span> },
    { id: "fecha", header: "Fecha atención", sortValue: (o) => o.fechaAtencion ?? "", cell: (o) => <span className="tabular-nums">{o.fechaAtencion ? fechaDoc(o.fechaAtencion) : "—"}</span> },
    { id: "enviada", header: "Enviada", hidden: true, sortValue: (o) => o.enviadaEn ?? "", cell: (o) => <span className="tabular-nums">{o.enviadaEn ? fechaDoc(o.enviadaEn) : "—"}</span> },
    {
      id: "mov", header: "Salida", sortValue: (o) => o.movimiento?.referencia ?? "",
      cell: (o) => o.movimiento ? <Link href={`/salidas/${o.movimiento.id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[12px] text-primary hover:underline">{o.movimiento.referencia}</Link> : <span className="text-muted-foreground">—</span>,
    },
  ];

  const exportar = () => descargarCsv(
    `liquidaciones-${new Date().toISOString().slice(0, 10)}.csv`,
    ["SOT", "Estado", "Técnico", "Servicio", "Cliente", "DNI/RUC", "Dirección", "Nº acta", "Instalado", "Retirado", "Fecha atención", "Enviada", "Liquidada", "Salida"],
    filas.map((o) => [o.numero, ESTADO_OT[o.estado].label, tecnicoDe(o), o.servicio?.nombre, o.clienteNombre, o.clienteDocumento, o.direccion, o.numeroActa,
      o._count.materiales, o._count.retiros, o.fechaAtencion ? fechaDoc(o.fechaAtencion) : "", o.enviadaEn ? fechaDoc(o.enviadaEn) : "", o.liquidadaEn ? fechaDoc(o.liquidadaEn) : "", o.movimiento?.referencia]),
  );

  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={ClipboardCheck}
          title="Liquidaciones"
          description="Logística carga las SOT · el técnico las rellena y envía · logística revisa contra el acta y valida."
          actions={
            <>
              <Button asChild variant="outline" size="sm"><Link href="/tecnico"><Smartphone className="h-4 w-4" /> Vista técnico</Link></Button>
              <Button asChild variant="outline" size="sm"><Link href="/liquidaciones/servicios"><ListTree className="h-4 w-4" /> Servicios</Link></Button>
              <Button variant="outline" size="sm" disabled={!filas.length} onClick={exportar}><Download className="h-4 w-4" /> Exportar</Button>
              {puedeCrear && <Button variant="outline" size="sm" onClick={() => setNueva(true)}><Plus className="h-4 w-4" /> Nueva SOT</Button>}
              {puedeCrear && <Button asChild size="sm"><Link href="/liquidaciones/cargar"><Upload className="h-4 w-4" /> Cargar SOT</Link></Button>}
            </>
          }
        />

        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <KpiCard label="Por llenar" value={conteo.PENDIENTE} sub="El técnico aún no la envía" />
          <KpiCard label="En aprobación" value={conteo.LISTA} accent="warn" sub="Logística debe revisarlas contra el acta" />
          <KpiCard label="Liquidadas" value={conteo.LIQUIDADA} accent="ok" sub="Material descontado / retiros ingresados" />
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por estado">
            {FILTROS.map((f) => (
              <button
                key={f} type="button" role="tab" aria-selected={filtro === f} onClick={() => setFiltro(f)}
                className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors",
                  filtro === f ? "border-primary/40 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground")}
              >
                {f === "TODAS" ? "Todas" : ESTADO_OT[f].label}
                <span className="rounded bg-muted px-1 text-[11px] tabular-nums">{conteo[f]}</span>
              </button>
            ))}
          </div>
          <select value={tecnico} onChange={(e) => setTecnico(e.target.value)} className={cn(selectCorp, "ml-auto h-8 w-full sm:w-60")} aria-label="Filtrar por técnico">
            <option value="">Todos los técnicos</option>
            {tecnicos.map((a) => <option key={a.id} value={a.id}>{a.persona?.nombre ?? a.nombre}</option>)}
          </select>
        </div>

        <DataTable
          columns={columnas}
          rows={filas}
          loading={ordenes === null}
          getRowId={(o) => o.id}
          onRowClick={(o) => router.push(`/liquidaciones/${o.id}`)}
          defaultSort={{ id: "numero", dir: "desc" }}
          pageSizes={[50, 100, 200]}
          search={{
            placeholder: "Buscar SOT, cliente, acta, técnico…",
            match: (o, q) => [o.numero, o.clienteNombre, o.clienteDocumento, o.numeroActa, tecnicoDe(o), o.servicio?.nombre, o.direccion].some((v) => v?.toLowerCase().includes(q)),
          }}
          emptyMessage={<span>Aún no hay liquidaciones.{puedeCrear && <> Pulsa <strong className="text-foreground">Cargar SOT</strong> para subirlas desde Excel.</>}</span>}
          dense
        />
      </PageBody>
      {nueva && <DialogoNuevaSOT almacenes={almacenes} onCerrar={() => setNueva(false)} onCreada={(id) => router.push(`/liquidaciones/${id}`)} />}
    </AppShell>
  );
}

function DialogoNuevaSOT({ almacenes, onCerrar, onCreada }: { almacenes: AlmacenOpt[]; onCerrar: () => void; onCreada: (id: string) => void }) {
  const [sot, setSot] = useState("");
  const [almacenId, setAlmacenId] = useState("");
  const [cliente, setCliente] = useState("");
  const [direccion, setDireccion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const crear = async () => {
    setGuardando(true);
    try {
      const r = await api<{ orden: { id: string; numero: string } }>("/api/v1/ordenes", {
        method: "POST",
        body: JSON.stringify({ numero: sot, almacenId, clienteNombre: cliente || null, direccion: direccion || null, materiales: [] }),
      });
      toast({ title: `SOT ${r.orden.numero} creada`, description: "El técnico ya la ve para rellenarla." });
      onCreada(r.orden.id);
    } catch (e) { avisar(e, "No se pudo crear la SOT"); setGuardando(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle className="text-[15px]">Nueva SOT</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Field label={<>Nº de SOT <span className="text-danger">*</span></>} hint="Es la identidad del acta: revísala bien.">
            <Input value={sot} onChange={(e) => setSot(e.target.value.toUpperCase().replace(/\s+/g, ""))} placeholder="Ej: 12345678" className="h-9 font-mono" autoFocus />
          </Field>
          <Field label={<>Técnico / cuadrilla <span className="text-danger">*</span></>}>
            <Combo value={almacenId} onChange={setAlmacenId} opciones={almacenes.filter((a) => a.persona).map((a) => ({ value: a.id, label: a.persona!.nombre, sub: a.codigo ?? undefined }))} placeholder="Seleccionar técnico…" ariaLabel="Técnico" />
          </Field>
          <Field label="Cliente / abonado"><Input value={cliente} onChange={(e) => setCliente(e.target.value)} className="h-9" /></Field>
          <Field label="Dirección"><Input value={direccion} onChange={(e) => setDireccion(e.target.value)} className="h-9" /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCerrar}>Cancelar</Button>
          <Button size="sm" disabled={!sot || !almacenId || guardando} onClick={crear}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} Crear SOT</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
