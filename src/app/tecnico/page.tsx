"use client";
// Vista del técnico (pensada para el celular): sus SOT por llenar, en aprobación y liquidadas, y su stock.
// Mientras no haya inicio de sesión, el técnico se elige una vez y queda recordado en este dispositivo.
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight, ClipboardList, MapPin, Package, UserRound } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { PanelReabastecimiento } from "@/components/lem/reabastecimiento-tecnico";
import { MisEquiposTecnico } from "@/components/lem/mis-equipos-tecnico";
import { BlocNotas, HoyHorario, MiStockResumen } from "@/components/lem/inicio-tecnico";
import { PanelTecnico } from "@/components/lem/panel-tecnico";
import { useAuth } from "@/components/lem/auth-provider";
import { StatusPill, selectCorp } from "@/components/lem/corp";
import { toast } from "@/hooks/use-toast";
import { ESTADO_OT, fechaDoc, type EstadoOTDoc } from "@/lib/documentos-meta";
import { cn } from "@/lib/utils";

interface AlmacenOpt { id: string; nombre: string; codigo: string | null; activo: boolean; persona: { nombre: string } | null }
interface OTFila {
  id: string; numero: string; estado: EstadoOTDoc; clienteNombre: string | null; direccion: string | null;
  fechaAtencion: string | null; enviadaEn: string | null; liquidadaEn: string | null; createdAt: string;
  servicio: { nombre: string } | null; _count: { materiales: number; retiros: number };
}
const CLAVE = "lemcorp.tecnico.almacen";

/** "ARIAS VERA ALONSO FRANCISCO" → "Arias Vera Alonso Francisco" (los nombres se guardan en mayúsculas) */
const nombrePropio = (n: string) => n.toLocaleLowerCase("es-PE").replace(/(^|\s)(\p{L})/gu, (_, e: string, l: string) => e + l.toLocaleUpperCase("es-PE"));
const iniciales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase();
const hoyLargo = () => {
  const t = new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function Tarjeta({ o }: { o: OTFila }) {
  return (
    <Link href={`/liquidaciones/${o.id}`} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 transition-[background-color,transform] duration-150 hover:bg-accent/50 active:scale-[0.985] active:bg-accent">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[15px] font-semibold">{o.numero}</span>
          <StatusPill tone={ESTADO_OT[o.estado].tone}>{ESTADO_OT[o.estado].label}</StatusPill>
        </div>
        <p className="mt-0.5 truncate text-[13px]">{o.clienteNombre ?? "Cliente sin nombre"}</p>
        {o.direccion && <p className="flex items-center gap-1 truncate text-[12px] text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{o.direccion}</p>}
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">
          {o.servicio?.nombre ?? "Sin servicio"}
          {o.estado === "LISTA" && o.enviadaEn && ` · enviada ${fechaDoc(o.enviadaEn)}`}
          {o.estado === "LIQUIDADA" && o.liquidadaEn && ` · liquidada ${fechaDoc(o.liquidadaEn)}`}
        </p>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

// El técnico ve su Inicio con el mismo diseño que el Inicio de la empresa (panel-tecnico.tsx);
// logística y administración ven aquí "Ver como técnico" para revisar las SOT y el stock de cualquiera.
export default function VistaTecnicoPage() {
  const { usuario, cargando } = useAuth();
  if (cargando) return <AppShell><div className="mx-auto w-full max-w-md px-4 pt-6 lg:max-w-6xl"><EsqueletoLista filas={4} alto="h-24" /></div></AppShell>;
  if (usuario?.rol === "TECNICO") return <AppShell><PanelTecnico /></AppShell>;
  return <VerComoTecnico />;
}

function VerComoTecnico() {
  const { usuario } = useAuth();
  const esTecnico = usuario?.rol === "TECNICO";
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [elegido, setElegido] = useState("");
  // El técnico siempre ve SU almacén; logística puede elegir cualquier técnico
  const almacenId = esTecnico ? usuario?.almacenId ?? "" : elegido;
  const [ordenes, setOrdenes] = useState<OTFila[] | null>(null);
  const [verLiquidadas, setVerLiquidadas] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- técnico recordado en este dispositivo
    try { const g = localStorage.getItem(CLAVE); if (g) setElegido(g); } catch { /* sin almacenamiento */ }
    fetch("/api/v1/estructura", { cache: "no-store" }).then((r) => r.json())
      .then((e) => setAlmacenes((e.empresas?.[0]?.obras ?? []).flatMap((o: { activo: boolean; almacenes: AlmacenOpt[] }) => (o.activo ? o.almacenes.filter((a) => a.activo && a.persona) : []))))
      .catch((err) => toast({ title: "No se pudo cargar", description: String(err?.message ?? err), variant: "destructive" }));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- recarga al cambiar de técnico
    setOrdenes(null);
    if (!almacenId) return;
    if (!esTecnico) { try { localStorage.setItem(CLAVE, almacenId); } catch { /* sin almacenamiento */ } }
    fetch(`/api/v1/ordenes?almacenId=${almacenId}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error); setOrdenes(j.ordenes); })
      .catch((err) => { toast({ title: "No se pudieron cargar tus SOT", description: String(err?.message ?? err), variant: "destructive" }); setOrdenes([]); });
  }, [almacenId, esTecnico]);

  const yo = almacenes.find((a) => a.id === almacenId)
    ?? (esTecnico && usuario?.almacenId ? { id: usuario.almacenId, nombre: usuario.almacenNombre ?? "", codigo: null, activo: true, persona: { nombre: usuario.nombre } } : undefined);
  const grupos = useMemo(() => ({
    porLlenar: (ordenes ?? []).filter((o) => o.estado === "PENDIENTE"),
    enAprobacion: (ordenes ?? []).filter((o) => o.estado === "LISTA"),
    liquidadas: (ordenes ?? []).filter((o) => o.estado === "LIQUIDADA").slice(0, 30),
  }), [ordenes]);
  const ordenados = [...almacenes].sort((a, b) => a.persona!.nombre.localeCompare(b.persona!.nombre, "es"));

  return (
    <AppShell>
      {/* Celular: una columna. PC: izquierda su resumen (saludo, stock, hoy, notas); derecha pedido y SOT */}
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-3 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:items-start lg:gap-x-6 lg:px-8 lg:pt-6">
        <div className="lg:col-start-1">
        <div className="mb-4 rounded-xl border border-border bg-card p-3.5">
          {esTecnico ? (
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[14px] font-semibold text-primary">{iniciales(usuario?.nombre ?? "")}</span>
              <div className="min-w-0">
                <p className="text-[11.5px] font-medium text-muted-foreground" suppressHydrationWarning>{hoyLargo()}</p>
                <p className="truncate text-[16px] font-semibold leading-tight">Hola, {nombrePropio(usuario?.nombre ?? "")}</p>
              </div>
            </div>
          ) : (
            <>
              <label className="mb-1 flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground"><UserRound className="h-3.5 w-3.5" /> Ver como técnico</label>
              <select value={almacenId} onChange={(e) => setElegido(e.target.value)} className={cn(selectCorp, "h-10 text-[14px]")} aria-label="Técnico">
                <option value="">Elige un técnico…</option>
                {ordenados.map((a) => <option key={a.id} value={a.id}>{a.persona!.nombre}</option>)}
              </select>
            </>
          )}
          {yo && !esTecnico && (
            <Link href={`/stock/${yo.id}`} className="mt-2.5 flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-[13px] font-medium hover:bg-muted">
              <span className="flex items-center gap-2"><Package className="h-4 w-4 text-muted-foreground" /> {esTecnico ? "Mi stock" : "Stock de " + (yo.persona?.nombre ?? yo.nombre)}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          )}
        </div>

        {/* Su stock valorizado y, solo para el técnico, su horario de hoy (personal) */}
        {almacenId && <MiStockResumen almacenId={almacenId} titulo={esTecnico ? "Mi stock" : `Stock de ${yo?.persona?.nombre ?? "técnico"}`} />}
        {esTecnico && <HoyHorario />}
        </div>

        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {esTecnico && almacenId && <PanelReabastecimiento />}
        {almacenId && <MisEquiposTecnico almacenId={almacenId} />}

        {!almacenId ? (
          <p className="py-10 text-center text-[13px] text-muted-foreground">{esTecnico ? "Tu usuario no tiene un almacén asignado. Pide a tu administrador que te lo asigne." : "Elige un técnico para ver sus SOT."}</p>
        ) : ordenes === null ? (
          <EsqueletoLista filas={4} alto="h-16" />
        ) : (
          <div className="anim-aparecer">
            {/* De un vistazo: lo que tiene por llenar y lo que espera aprobación */}
            <div className="mb-5 grid grid-cols-2 gap-2">
              {[
                { n: grupos.porLlenar.length, t: "Por llenar", tono: grupos.porLlenar.length ? "text-primary" : "text-foreground" },
                { n: grupos.enAprobacion.length, t: "En aprobación", tono: "text-foreground" },
              ].map((c) => (
                <div key={c.t} className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <p className={cn("text-[24px] font-semibold leading-none tabular-nums", c.tono)}>{c.n}</p>
                  <p className="mt-1.5 text-[12px] text-muted-foreground">{c.t}</p>
                </div>
              ))}
            </div>
            <section className="mb-5">
              <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                <ClipboardList className="h-3.5 w-3.5" /> Por llenar · {grupos.porLlenar.length}
              </h2>
              {grupos.porLlenar.length === 0
                ? (
                  <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-7 text-center">
                    <CheckCircle2 className="h-6 w-6 text-ok" strokeWidth={1.8} />
                    <p className="text-[13.5px] font-medium">Todo al día</p>
                    <p className="text-[12.5px] text-muted-foreground">No tienes SOT por llenar.</p>
                  </div>
                )
                : <div className="space-y-2">{grupos.porLlenar.map((o) => <Tarjeta key={o.id} o={o} />)}</div>}
            </section>
            {grupos.enAprobacion.length > 0 && (
              <section className="mb-5">
                <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">En aprobación · {grupos.enAprobacion.length}</h2>
                <div className="space-y-2">{grupos.enAprobacion.map((o) => <Tarjeta key={o.id} o={o} />)}</div>
              </section>
            )}
            {grupos.liquidadas.length > 0 && (
              <section>
                <button type="button" onClick={() => setVerLiquidadas((v) => !v)} className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
                  Liquidadas · {grupos.liquidadas.length} {verLiquidadas ? "▾" : "▸"}
                </button>
                {verLiquidadas && <div className="space-y-2">{grupos.liquidadas.map((o) => <Tarjeta key={o.id} o={o} />)}</div>}
              </section>
            )}
          </div>
        )}
        </div>

        {/* Bloc de notas personal: solo lo ve el técnico */}
        {esTecnico && <div className="mt-5 lg:col-start-1 lg:mt-0"><BlocNotas /></div>}
      </div>
    </AppShell>
  );
}
