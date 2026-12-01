"use client";
// Reabastecimiento pedido por el técnico (mismo recorrido que la referencia, con la marca y colores de Pirwa):
//  - DialogoReabastecimiento: "Pedir reabastecimiento" → almacén que surte → material disponible (con "ya tienes N")
//    → Revisar → "Revisa tu solicitud" → Confirmar y enviar. Nace en revisión del almacén.
//  - ListaSolicitudes ("Mis solicitudes"): por recibir (el técnico confirma que lo recibió: recién ahí entra a su stock),
//    en revisión del almacén (las puede cancelar) e historial.
//  - PanelReabastecimiento: bloque para la vista /tecnico (botón + lo que hay por recibir + enlace a Mis solicitudes).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronRight, Loader2, Minus, Package, PackageCheck, PackagePlus, Plus, Search, Send, TriangleAlert, X } from "lucide-react";
import { StatusPill } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { fechaDoc } from "@/lib/documentos-meta";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

interface ProductoPedido { productoId: string; sku: string; nombre: string; udm: string | null; requiereSerie: boolean; tengo: number; enZona: number }
export interface Entrega {
  id: string; referencia: string | null; estado: "BORRADOR" | "EN_REVISION" | "LISTO" | "HECHO" | "CANCELADO"; pedido: boolean;
  instrucciones: string | null; observacion: string | null; usuario: string | null; createdAt: string; validadoEn: string | null;
  almacenOrigen: { nombre: string } | null;
  items: { cantidad: number; series: string[]; producto: { sku: string; nombre: string; udm: string | null } }[];
}
export interface DatosReabastecimiento {
  almacen: { id: string; nombre: string };
  zona: { id: string; nombre: string; proyecto: string } | null;
  productos: ProductoPedido[];
  entregas: Entrega[];
}

const n = (x: number) => x.toLocaleString("es-PE");
const und = (u: string | null) => (u ?? "UNIDADES").toUpperCase();

async function enviar(url: string, cuerpo: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({ ok: false, error: "Respuesta no válida" }));
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j;
}

/** Datos del técnico: productos para pedir y sus solicitudes. */
export function useReabastecimiento() {
  const [datos, setDatos] = useState<DatosReabastecimiento | null>(null);
  const [cargando, setCargando] = useState(true);
  const pedir = useCallback(() =>
    fetch("/api/v1/reabastecimiento", { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error); setDatos(j); })
      .catch((e) => toast({ title: "No se pudo cargar tu material", description: String(e?.message ?? e), variant: "destructive" }))
      .finally(() => setCargando(false)), []);
  const cargar = useCallback(() => { setCargando(true); return pedir(); }, [pedir]);
  useEffect(() => { pedir(); }, [pedir]);
  return { datos, cargar, cargando };
}

// ─────────── Ventana "Pedir reabastecimiento" ───────────
/** almacenId: el almacén del técnico para el que se pide (lo pasa logística o el almacenero; el técnico no lo necesita). */
export function DialogoReabastecimiento({ abierto, onCerrar, onEnviado, almacenId, porTecnico = true }: {
  abierto: boolean; onCerrar: () => void; onEnviado?: () => void; almacenId?: string; porTecnico?: boolean;
}) {
  const [datos, setDatos] = useState<DatosReabastecimiento | null>(null);
  const [cant, setCant] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [nota, setNota] = useState("");
  const [paso, setPaso] = useState<"elegir" | "revisar">("elegir");
  const [enviando, setEnviando] = useState(false);

  // Cada vez que se abre: lista fresca (el disponible cambia con los pedidos de otros técnicos) y formulario limpio
  useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    fetch(`/api/v1/reabastecimiento${almacenId ? `?almacenId=${encodeURIComponent(almacenId)}` : ""}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (!vivo) return; if (!j.ok) throw new Error(j.error); setDatos(j); })
      .catch((e) => { if (vivo) toast({ title: "No se pudo cargar el material", description: String(e?.message ?? e), variant: "destructive" }); });
    return () => { vivo = false; setCant({}); setQ(""); setNota(""); setPaso("elegir"); setDatos(null); };
  }, [abierto, almacenId]);

  const productos = useMemo(() => datos?.productos ?? [], [datos]);
  const lista = useMemo(() => {
    const t = normalizarNombre(q);
    return productos.filter((p) => !t || normalizarNombre(`${p.nombre} ${p.sku}`).includes(t));
  }, [productos, q]);
  const elegidos = productos.filter((p) => (cant[p.productoId] ?? 0) > 0);
  const totalUnd = elegidos.reduce((s, p) => s + (cant[p.productoId] ?? 0), 0);
  const poner = (p: ProductoPedido, v: number) => setCant((c) => ({ ...c, [p.productoId]: Math.max(0, Math.min(p.enZona, Math.floor(v || 0))) }));

  const confirmar = async () => {
    setEnviando(true);
    try {
      const j = await enviar("/api/v1/reabastecimiento", { items: elegidos.map((p) => ({ productoId: p.productoId, cantidad: cant[p.productoId] })), nota: nota.trim() || undefined, almacenId });
      toast({
        title: "Solicitud enviada · en revisión del almacén",
        description: porTecnico
          ? `${j.documento.referencia}. Entra a tu stock cuando confirmes que lo recibiste.`
          : `${j.documento.referencia}. Está en Transferencias; entra al stock del técnico cuando confirme que lo recibió.`,
      });
      onEnviado?.();
      onCerrar();
    } catch (e) {
      toast({ title: "No se pudo enviar la solicitud", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  };

  const resumen = (
    <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
      <Package className="h-3.5 w-3.5" /> {elegidos.length} producto{elegidos.length === 1 ? "" : "s"} · {n(totalUnd)} unidades
    </span>
  );

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && !enviando && onCerrar()}>
      <DialogContent className="flex max-h-[92dvh] max-w-[440px] flex-col gap-0 p-0">
        <DialogHeader className="space-y-0.5 border-b border-border px-5 pb-3 pt-4 text-left">
          <DialogTitle className="text-[16px]">Pedir reabastecimiento</DialogTitle>
          <DialogDescription className="truncate text-[12px] uppercase">{datos?.almacen.nombre ?? "…"}</DialogDescription>
        </DialogHeader>

        {!datos ? (
          <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
        ) : !datos.zona ? (
          <p className="px-5 py-10 text-center text-[13px] text-muted-foreground">{porTecnico ? "Tu almacén no tiene un almacén de zona asignado. Pide a logística que lo asigne." : "Este técnico no tiene un almacén de zona asignado. Asígnalo en Estructura."}</p>
        ) : paso === "elegir" ? (
          <div className="flex min-h-0 flex-1 flex-col px-5 pt-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Almacén de origen</p>
            <div className="mt-1 flex h-9 items-center rounded-md border border-border bg-muted/40 px-3 text-[13px] font-medium">{datos.zona.nombre}</div>
            <p className="mt-1 text-[11px] text-muted-foreground">{porTecnico ? "Tu almacén de zona" : "Almacén de zona del técnico"} · proyecto {datos.zona.proyecto}</p>

            <p className="mt-3 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Material disponible en el almacén</p>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto o SKU…" className="h-9 pl-8 text-[13px]" />
            </div>
            <ul className="-mx-1 mt-2 min-h-[180px] flex-1 space-y-1.5 overflow-y-auto px-1 pb-3">
              {lista.length === 0 && <li className="py-8 text-center text-[13px] text-muted-foreground">{productos.length ? "Nada coincide con la búsqueda" : "El almacén no tiene material disponible"}</li>}
              {lista.map((p) => {
                const v = cant[p.productoId] ?? 0;
                const sinStock = p.enZona <= 0;
                return (
                  <li key={p.productoId} className={cn("flex items-center gap-2 rounded-md border px-3 py-2 transition-colors", v > 0 ? "border-primary/50 bg-primary/5" : "border-border bg-card")}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold uppercase">{p.nombre}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        <span className="font-mono">{p.sku}</span> · {und(p.udm)} · {sinStock ? <span className="text-danger">sin disponible</span> : <>disp. {n(p.enZona)}</>}
                        {p.tengo > 0 && <> · <span className="font-medium text-warn">{porTecnico ? "ya tienes" : "ya tiene"} {n(p.tengo)}</span></>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-border">
                      <button type="button" aria-label={`Quitar uno de ${p.nombre}`} disabled={v <= 0} onClick={() => poner(p, v - 1)}
                        className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:bg-accent disabled:opacity-30">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        inputMode="numeric" aria-label={`Cantidad de ${p.nombre}`} disabled={sinStock}
                        value={v} onFocus={(e) => e.target.select()} onChange={(e) => poner(p, Number(e.target.value.replace(/\D/g, "")))}
                        className="h-8 w-11 border-x border-border bg-background text-center text-[13px] tabular-nums outline-none disabled:opacity-40"
                      />
                      <button type="button" aria-label={`Añadir uno de ${p.nombre}`} disabled={sinStock || v >= p.enZona} onClick={() => poner(p, v + 1)}
                        className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:bg-accent disabled:opacity-30">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col px-5 pt-3">
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[12.5px]">
              Te surte: <b>{datos.zona.nombre}</b> · proyecto {datos.zona.proyecto}
            </div>
            <p className="mt-3 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Revisa tu solicitud</p>
            <ul className="mt-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto">
              {elegidos.map((p) => (
                <li key={p.productoId} className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-semibold uppercase">{p.nombre}</span>
                    <span className="block truncate text-[11px] text-muted-foreground"><span className="font-mono">{p.sku}</span>{p.tengo > 0 && <> · <span className="text-warn">{porTecnico ? "ya tienes" : "ya tiene"} {n(p.tengo)}</span></>}</span>
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums">pides {n(cant[p.productoId])}</span>
                </li>
              ))}
            </ul>
            <Textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} rows={2} placeholder="Nota para el almacén (opcional)" className="mt-2 text-[13px]" />
            <p className="mt-2 pb-3 text-[11px] leading-snug text-muted-foreground">
              Nace en revisión del almacén. El almacén asigna las series de los equipos que las llevan. {porTecnico ? "Entra a tu stock solo cuando tú confirmes que lo recibiste." : "Entra al stock del técnico solo cuando lo confirme desde su usuario."}
            </p>
          </div>
        )}

        {datos?.zona && (
          <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
            {resumen}
            {paso === "elegir" ? (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={onCerrar}>Cancelar</Button>
                <Button size="sm" disabled={!elegidos.length} onClick={() => setPaso("revisar")}>Revisar <ArrowRight className="h-3.5 w-3.5" /></Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={enviando} onClick={() => setPaso("elegir")}>Volver</Button>
                <Button size="sm" disabled={enviando} onClick={confirmar}>
                  {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Confirmar y enviar <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─────────── Mis solicitudes ───────────
export function ListaSolicitudes({ entregas, onCambio }: { entregas: Entrega[]; onCambio: () => void }) {
  const [verHistorial, setVerHistorial] = useState(false);
  const porRecibir = entregas.filter((e) => e.estado === "LISTO");
  const enviados = entregas.filter((e) => e.estado === "EN_REVISION" || e.estado === "BORRADOR");
  const historial = entregas.filter((e) => e.estado === "HECHO" || e.estado === "CANCELADO");
  if (!entregas.length) return <p className="rounded-lg border border-dashed border-border px-3 py-8 text-center text-[13px] text-muted-foreground">Todavía no enviaste solicitudes al almacén.</p>;
  return (
    <div className="space-y-5">
      {porRecibir.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"><PackageCheck className="h-3.5 w-3.5" /> Por recibir · {porRecibir.length}</h2>
          <div className="space-y-2">{porRecibir.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={onCambio} />)}</div>
        </section>
      )}
      {enviados.length > 0 && (
        <section>
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">En revisión del almacén · {enviados.length}</h2>
          <div className="space-y-2">{enviados.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={onCambio} />)}</div>
        </section>
      )}
      {historial.length > 0 && (
        <section>
          <button type="button" onClick={() => setVerHistorial((v) => !v)} className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
            Historial · {historial.length} {verHistorial ? "▾" : "▸"}
          </button>
          {verHistorial && <div className="space-y-2">{historial.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={onCambio} />)}</div>}
        </section>
      )}
    </div>
  );
}

/** Bloque para /tecnico: botón de pedir, lo que hay por recibir y enlace a Mis solicitudes. */
/** `sinBoton`: el botón "Pedir reabastecimiento" está en otro lado (cabecera del Inicio del técnico); al enviar desde ahí
 *  se avisa con el evento "pirwa-reabastecimiento" para refrescar la lista. */
export function PanelReabastecimiento({ sinBoton = false }: { sinBoton?: boolean } = {}) {
  const { datos, cargar } = useReabastecimiento();
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    const f = () => { void cargar(); };
    window.addEventListener("pirwa-reabastecimiento", f);
    return () => window.removeEventListener("pirwa-reabastecimiento", f);
  }, [cargar]);
  const porRecibir = (datos?.entregas ?? []).filter((e) => e.estado === "LISTO");
  const enRevision = (datos?.entregas ?? []).filter((e) => e.estado === "EN_REVISION" || e.estado === "BORRADOR").length;
  return (
    <section className={sinBoton ? undefined : "mb-5"}>
      {!sinBoton && <Button className="h-11 w-full text-[14px]" onClick={() => setAbierto(true)}><PackagePlus className="h-4 w-4" /> Pedir reabastecimiento</Button>}
      <Link href="/solicitudes" className={cn(!sinBoton && "mt-2", "flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-[13px] font-medium hover:bg-muted")}>
        <span>Mis solicitudes{enRevision ? <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">· {enRevision} en revisión</span> : null}</span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </Link>
      {porRecibir.length > 0 && (
        <div className="mt-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground"><PackageCheck className="h-3.5 w-3.5" /> Por recibir · {porRecibir.length}</h2>
          <div className="space-y-2">{porRecibir.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={cargar} />)}</div>
        </div>
      )}
      <DialogoReabastecimiento abierto={abierto} onCerrar={() => setAbierto(false)} onEnviado={cargar} />
    </section>
  );
}

function TarjetaEntrega({ e, onCambio }: { e: Entrega; onCambio: () => void }) {
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [reportando, setReportando] = useState(false);
  const [nota, setNota] = useState("");
  const total = e.items.reduce((s, i) => s + i.cantidad, 0);

  const accion = async (accion: "confirmar" | "cancelar" | "reportar") => {
    setTrabajando(accion);
    try {
      await enviar(`/api/v1/reabastecimiento/${e.id}`, { accion, nota: accion === "reportar" ? nota : undefined });
      toast({ title: accion === "confirmar" ? "Recibido: ya está en tu stock" : accion === "cancelar" ? "Solicitud cancelada" : "Reporte enviado al almacén" });
      setReportando(false);
      onCambio();
    } catch (err) {
      toast({ title: "No se pudo", description: String((err as Error)?.message ?? err), variant: "destructive" });
    } finally {
      setTrabajando(null);
    }
  };

  const estado = {
    BORRADOR: { texto: "El almacén lo está corrigiendo", tone: "neutral" as const },
    EN_REVISION: { texto: "En revisión del almacén", tone: "warn" as const },
    LISTO: { texto: "Despachado: confirma al recibir", tone: "info" as const },
    HECHO: { texto: "Recibido", tone: "ok" as const },
    CANCELADO: { texto: "Cancelado", tone: "danger" as const },
  }[e.estado];

  return (
    <div className={cn("rounded-lg border bg-card p-3.5", e.estado === "LISTO" ? "border-primary/40" : "border-border")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[13.5px] font-semibold">{e.referencia}</span>
        <StatusPill tone={estado.tone}>{estado.texto}</StatusPill>
      </div>
      <p className="mt-0.5 text-[11.5px] text-muted-foreground">
        {e.pedido ? "Tu solicitud" : `Entrega de ${e.almacenOrigen?.nombre ?? "almacén"}`} · {fechaDoc(e.estado === "HECHO" ? e.validadoEn : e.createdAt)} · {n(total)} und
      </p>
      <ul className="mt-2 divide-y divide-border rounded-md border border-border text-[12.5px]">
        {e.items.map((i, k) => (
          <li key={k} className="flex items-start justify-between gap-3 px-2.5 py-1.5">
            <span className="min-w-0">
              <span className="block truncate">{i.producto.nombre}</span>
              {i.series.length > 0 && <span className="block truncate font-mono text-[11px] text-muted-foreground">{i.series.join(", ")}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{n(i.cantidad)} <span className="font-normal text-muted-foreground">{(i.producto.udm ?? "und").toLowerCase()}</span></span>
          </li>
        ))}
      </ul>
      {e.estado === "BORRADOR" && e.observacion && <p className="mt-2 whitespace-pre-line text-[11.5px] text-muted-foreground">{e.observacion}</p>}

      {e.estado === "LISTO" && !reportando && (
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <Button className="h-10" disabled={!!trabajando} onClick={() => accion("confirmar")}>
            {trabajando === "confirmar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Recibí todo, confirmar
          </Button>
          <Button variant="outline" className="h-10" disabled={!!trabajando} onClick={() => setReportando(true)} aria-label="Reportar un problema" title="Reportar un problema">
            <TriangleAlert className="h-4 w-4" />
          </Button>
        </div>
      )}
      {e.estado === "LISTO" && reportando && (
        <div className="mt-3 space-y-2">
          <Textarea value={nota} onChange={(x) => setNota(x.target.value)} maxLength={500} rows={2} placeholder="¿Qué pasó? Ej.: me llegaron 2 routers, no 3" className="text-[13px]" />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" disabled={!!trabajando} onClick={() => setReportando(false)}>Volver</Button>
            <Button className="flex-1" disabled={!!trabajando || !nota.trim()} onClick={() => accion("reportar")}>
              {trabajando === "reportar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar reporte
            </Button>
          </div>
        </div>
      )}
      {e.pedido && e.estado === "EN_REVISION" && (
        <Button variant="ghost" size="sm" className="mt-2 text-destructive" disabled={!!trabajando} onClick={() => accion("cancelar")}>
          {trabajando === "cancelar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Cancelar solicitud
        </Button>
      )}
    </div>
  );
}
