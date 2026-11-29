"use client";
// Vista del técnico (pensada para el celular): sus SOT por llenar, en aprobación y liquidadas, y su stock.
// Mientras no haya inicio de sesión, el técnico se elige una vez y queda recordado en este dispositivo.
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ClipboardList, MapPin, Package, UserRound } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { PanelReabastecimiento } from "@/components/lem/reabastecimiento-tecnico";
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

function Tarjeta({ o }: { o: OTFila }) {
  return (
    <Link href={`/liquidaciones/${o.id}`} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3.5 transition-colors active:bg-accent hover:bg-accent/50">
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

export default function VistaTecnicoPage() {
  const { usuario } = useAuth();
  const esTecnico = usuario?.rol === "TECNICO";
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [elegido, setElegido] = useState("");
  // El técnico siempre ve SU almacén; logística puede elegir cualquier técnico
  const almacenId = esTecnico ? usuario?.almacenId ?? "" : elegido;
  const [ordenes, setOrdenes] = useState<OTFila[] | null>(null);
  const [verLiquidadas, setVerLiquidadas] = useState(false);
  // "Pedir reabastecimiento" desde Mi stock llega con ?pedir=1 y abre la lista directamente
  const [pedirAlEntrar, setPedirAlEntrar] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee la dirección solo en el navegador
    setPedirAlEntrar(new URLSearchParams(window.location.search).get("pedir") === "1");
  }, []);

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
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-3">
        <div className="mb-4 rounded-lg border border-border bg-card p-3.5">
          {esTecnico ? (
            <div>
              <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground"><UserRound className="h-3.5 w-3.5" /> Hola</p>
              <p className="text-[16px] font-semibold">{usuario?.nombre}</p>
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
          {yo && (
            <Link href={`/stock/${yo.id}`} className="mt-2.5 flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-[13px] font-medium hover:bg-muted">
              <span className="flex items-center gap-2"><Package className="h-4 w-4 text-muted-foreground" /> {esTecnico ? "Mi stock" : "Stock de " + (yo.persona?.nombre ?? yo.nombre)}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          )}
        </div>

        {esTecnico && almacenId && <PanelReabastecimiento abrirAlCargar={pedirAlEntrar} />}

        {!almacenId ? (
          <p className="py-10 text-center text-[13px] text-muted-foreground">{esTecnico ? "Tu usuario no tiene un almacén asignado. Pide a tu administrador que te lo asigne." : "Elige un técnico para ver sus SOT."}</p>
        ) : ordenes === null ? (
          <EsqueletoLista filas={4} alto="h-16" />
        ) : (
          <>
            <section className="mb-5">
              <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                <ClipboardList className="h-3.5 w-3.5" /> Por llenar · {grupos.porLlenar.length}
              </h2>
              {grupos.porLlenar.length === 0
                ? <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[13px] text-muted-foreground">No tienes SOT por llenar.</p>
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
          </>
        )}
      </div>
    </AppShell>
  );
}
