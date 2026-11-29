"use client";
// Reabastecimiento desde el celular del técnico:
//  - "Pedir reabastecimiento": lista de sus productos (y lo que hay en su zona) → elige cantidades → se crea el pedido.
//  - "Por recibir": lo que el almacén ya despachó → el técnico confirma que lo recibió (recién ahí entra a su stock)
//    o reporta un problema.
//  - "Pedidos enviados": esperando que el almacén los despache (los puede cancelar).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Minus, PackageCheck, PackagePlus, Plus, Search, Send, TriangleAlert, X } from "lucide-react";
import { StatusPill } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { fechaDoc } from "@/lib/documentos-meta";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

interface ProductoPedido { productoId: string; sku: string; nombre: string; udm: string | null; requiereSerie: boolean; tengo: number; enZona: number }
interface Entrega {
  id: string; referencia: string | null; estado: "BORRADOR" | "EN_REVISION" | "LISTO" | "HECHO" | "CANCELADO"; pedido: boolean;
  instrucciones: string | null; observacion: string | null; usuario: string | null; createdAt: string; validadoEn: string | null;
  almacenOrigen: { nombre: string } | null;
  items: { cantidad: number; series: string[]; producto: { sku: string; nombre: string; udm: string | null } }[];
}
interface Datos { almacen: { id: string; nombre: string }; zona: { id: string; nombre: string } | null; productos: ProductoPedido[]; entregas: Entrega[] }

const n = (x: number) => x.toLocaleString("es-PE");

async function enviar(url: string, cuerpo: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({ ok: false, error: "Respuesta no válida" }));
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j;
}

/** Bloque completo para la vista del técnico: botón de pedir + por recibir + pedidos enviados + historial. */
export function PanelReabastecimiento({ abrirAlCargar = false }: { abrirAlCargar?: boolean }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);

  const yaAbrio = useRef(false);
  const cargar = useCallback(() => {
    fetch("/api/v1/reabastecimiento", { cache: "no-store" }).then((r) => r.json())
      .then((j) => {
        if (!j.ok) throw new Error(j.error);
        setDatos(j);
        // Viene de "Pedir reabastecimiento" en Mi stock: se abre la lista una sola vez
        if (abrirAlCargar && !yaAbrio.current) { yaAbrio.current = true; setAbierto(true); }
      })
      .catch((e) => toast({ title: "No se pudo cargar tu material", description: String(e?.message ?? e), variant: "destructive" }));
  }, [abrirAlCargar]);
  useEffect(() => { cargar(); }, [cargar]);

  const porRecibir = (datos?.entregas ?? []).filter((e) => e.estado === "LISTO");
  const enviados = (datos?.entregas ?? []).filter((e) => e.estado === "EN_REVISION" || e.estado === "BORRADOR");
  const historial = (datos?.entregas ?? []).filter((e) => e.estado === "HECHO" || e.estado === "CANCELADO");

  return (
    <section className="mb-5">
      <Button className="h-11 w-full text-[14px]" onClick={() => setAbierto(true)} disabled={!datos}>
        {datos ? <PackagePlus className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />} Pedir reabastecimiento
      </Button>

      {porRecibir.length > 0 && (
        <div className="mt-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
            <PackageCheck className="h-3.5 w-3.5" /> Por recibir · {porRecibir.length}
          </h2>
          <div className="space-y-2">{porRecibir.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={cargar} />)}</div>
        </div>
      )}
      {enviados.length > 0 && (
        <div className="mt-4">
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Pedidos enviados · {enviados.length}</h2>
          <div className="space-y-2">{enviados.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={cargar} />)}</div>
        </div>
      )}
      {historial.length > 0 && (
        <div className="mt-4">
          <button type="button" onClick={() => setVerHistorial((v) => !v)} className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
            Material recibido · {historial.length} {verHistorial ? "▾" : "▸"}
          </button>
          {verHistorial && <div className="space-y-2">{historial.map((e) => <TarjetaEntrega key={e.id} e={e} onCambio={cargar} />)}</div>}
        </div>
      )}

      {datos && <DialogoPedido abierto={abierto} onCerrar={() => setAbierto(false)} datos={datos} onCreado={() => { setAbierto(false); cargar(); }} />}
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
      toast({ title: accion === "confirmar" ? "Recibido: ya está en tu stock" : accion === "cancelar" ? "Pedido cancelado" : "Reporte enviado al almacén" });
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
    EN_REVISION: { texto: "Esperando despacho", tone: "warn" as const },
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
        {e.pedido ? "Tu pedido" : `Entrega de ${e.almacenOrigen?.nombre ?? "almacén"}`} · {fechaDoc(e.estado === "HECHO" ? e.validadoEn : e.createdAt)} · {n(total)} und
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
          <Button variant="outline" className="h-10" disabled={!!trabajando} onClick={() => setReportando(true)} aria-label="Reportar un problema">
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
          {trabajando === "cancelar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Cancelar pedido
        </Button>
      )}
    </div>
  );
}

function DialogoPedido({ abierto, onCerrar, datos, onCreado }: { abierto: boolean; onCerrar: () => void; datos: Datos; onCreado: () => void }) {
  const [cant, setCant] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [revisar, setRevisar] = useState(false);

  useEffect(() => { if (abierto) { setCant({}); setQ(""); setNota(""); setRevisar(false); } }, [abierto]);

  const lista = useMemo(() => {
    const t = normalizarNombre(q);
    return datos.productos.filter((p) => !t || normalizarNombre(`${p.nombre} ${p.sku}`).includes(t));
  }, [datos.productos, q]);
  const elegidos = datos.productos.filter((p) => (cant[p.productoId] ?? 0) > 0);
  const totalUnd = elegidos.reduce((s, p) => s + (cant[p.productoId] ?? 0), 0);

  const poner = (p: ProductoPedido, v: number) => setCant((c) => ({ ...c, [p.productoId]: Math.max(0, Math.min(p.enZona, Math.floor(v || 0))) }));

  const crear = async () => {
    setEnviando(true);
    try {
      const j = await enviar("/api/v1/reabastecimiento", { items: elegidos.map((p) => ({ productoId: p.productoId, cantidad: cant[p.productoId] })), nota: nota.trim() || undefined });
      toast({ title: `Pedido ${j.documento.referencia} enviado`, description: `${datos.zona?.nombre ?? "El almacén"} lo verá para despacharlo.` });
      onCreado();
    } catch (e) {
      toast({ title: "No se pudo enviar el pedido", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && !enviando && onCerrar()}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-3 p-4 sm:p-5">
        <DialogHeader>
          <DialogTitle>{revisar ? "Revisa tu pedido" : "Pedir reabastecimiento"}</DialogTitle>
          <DialogDescription>
            {datos.zona ? <>Se lo pides a <b className="text-foreground">{datos.zona.nombre}</b>. Entra a tu stock solo cuando tú confirmes que lo recibiste.</> : "Tu almacén no tiene un almacén de zona asignado. Pide a logística que lo asigne."}
          </DialogDescription>
        </DialogHeader>

        {!revisar ? (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto o SKU" className="h-10 pl-8 text-[14px]" />
            </div>
            <ul className="-mx-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1">
              {lista.length === 0 && <li className="py-8 text-center text-[13px] text-muted-foreground">{datos.productos.length ? "Nada coincide con la búsqueda" : "No hay productos en tu stock ni en tu zona"}</li>}
              {lista.map((p) => {
                const v = cant[p.productoId] ?? 0;
                const sinZona = p.enZona <= 0;
                return (
                  <li key={p.productoId} className={cn("flex items-center gap-2 rounded-lg border px-2.5 py-2", v > 0 ? "border-primary/50 bg-primary/5" : "border-border")}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{p.nombre}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        Tienes <b className="font-semibold text-foreground">{n(p.tengo)}</b> · {sinZona ? <span className="text-danger">sin stock en almacén</span> : <>almacén {n(p.enZona)}</>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" aria-label={`Quitar uno de ${p.nombre}`} disabled={v <= 0} onClick={() => poner(p, v - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground disabled:opacity-30">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        inputMode="numeric" aria-label={`Cantidad de ${p.nombre}`} disabled={sinZona}
                        value={v || ""} placeholder="0" onChange={(e) => poner(p, Number(e.target.value.replace(/\D/g, "")))}
                        className="h-8 w-12 rounded-md border border-input bg-background text-center text-[13px] tabular-nums disabled:opacity-40"
                      />
                      <button type="button" aria-label={`Añadir uno de ${p.nombre}`} disabled={sinZona || v >= p.enZona} onClick={() => poner(p, v + 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground disabled:opacity-30">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button className="h-11 w-full" disabled={!elegidos.length || !datos.zona} onClick={() => setRevisar(true)}>
                {elegidos.length ? `Continuar · ${elegidos.length} producto${elegidos.length > 1 ? "s" : ""}, ${n(totalUnd)} und` : "Elige lo que necesitas"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto rounded-md border border-border text-[13px]">
              {elegidos.map((p) => (
                <li key={p.productoId} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 truncate">{p.nombre}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{n(cant[p.productoId])}</span>
                </li>
              ))}
            </ul>
            <Textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} rows={2} placeholder="Nota para el almacén (opcional)" className="text-[13px]" />
            <DialogFooter className="grid grid-cols-2 gap-2 sm:gap-2">
              <Button variant="outline" className="h-11" disabled={enviando} onClick={() => setRevisar(false)}>Cambiar</Button>
              <Button className="h-11" disabled={enviando} onClick={crear}>
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar pedido
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
