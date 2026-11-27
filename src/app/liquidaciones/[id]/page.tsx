"use client";
// Liquidación de una SOT. El técnico la rellena desde el celular (datos del acta, lo instalado y lo retirado)
// y la envía; queda EN APROBACIÓN (su material reservado) y logística la revisa contra el acta,
// la corrige si hace falta y la valida: sale lo instalado y entra lo retirado a su almacén (RETIRO).
import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ban, CheckCheck, Loader2, Plus, Printer, RotateCcw, Save, ScanLine, Send, Trash2, Undo2, X } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Combo } from "@/components/lem/combo";
import { Field, PageBody, StatusPill, selectCorp } from "@/components/lem/corp";
import { DialogoSeriesExistentes, type Producto } from "@/components/lem/documento-operacion";
import { ServicioSelector, cadenaServicio, type ServicioNodo } from "@/components/lem/servicio-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { ESTADO_OT, fechaDoc, type EstadoOTDoc } from "@/lib/documentos-meta";
import { esLogistica } from "@/lib/auth-shared";
import { cn } from "@/lib/utils";

interface UbicacionOpt { id: string; ruta: string; principal: boolean; activo: boolean }
interface AlmacenOpt { id: string; nombre: string; codigo: string | null; obraId: string; obraNombre: string; activo: boolean; ubicaciones: UbicacionOpt[]; persona: { nombre: string } | null }
interface LineaServidor { productoId: string; cantidad: number; series: string[] }
interface OTServidor {
  id: string; numero: string; estado: EstadoOTDoc; almacenId: string; ubicacionId: string | null; servicioId: string | null;
  clienteNombre: string | null; clienteDocumento: string | null; direccion: string | null; fechaAtencion: string | null;
  numeroActa: string | null; confirmacionServicio: string | null; comentarios: string | null; observacionLogistica: string | null;
  usuario: string | null; enviadaEn: string | null; liquidadaEn: string | null; createdAt: string; servicioRuta: string | null;
  obra: { nombre: string };
  movimiento: { id: string; referencia: string | null } | null;
  movimientoRetiro: { id: string; referencia: string | null } | null;
  materiales: LineaServidor[]; retiros: LineaServidor[];
}
interface Linea { key: string; productoId: string; cantidad: number; series: string[] }
type Accion = "enviar" | "devolver" | "liquidar" | "cancelar" | "reabrir";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisar = (e: unknown, t = "No se pudo completar") => toast({ title: t, description: e instanceof Error ? e.message : String(e), variant: "destructive" });
let contador = 0;
const clave = () => `m${Date.now().toString(36)}${(contador++).toString(36)}`;
const aLineas = (ls: LineaServidor[]) => ls.map((m) => ({ key: clave(), productoId: m.productoId, cantidad: m.cantidad, series: m.series }));
const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const MENSAJE: Record<Accion, string> = {
  enviar: "Enviada a aprobación: logística la revisará", devolver: "Devuelta al técnico", liquidar: "Liquidación validada",
  cancelar: "Liquidación cancelada", reabrir: "Liquidación reabierta: movimientos revertidos",
};

export default function DetalleLiquidacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { usuario } = useAuth();
  const [ot, setOt] = useState<OTServidor | null>(null);
  const [cargando, setCargando] = useState(true);
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [servicios, setServicios] = useState<ServicioNodo[]>([]);
  const [stock, setStock] = useState<Map<string, number>>(new Map());

  const [almacenId, setAlmacenId] = useState("");
  const [ubicacionId, setUbicacionId] = useState("");
  const [servicioId, setServicioId] = useState("");
  const [cliente, setCliente] = useState("");
  const [docCliente, setDocCliente] = useState("");
  const [direccion, setDireccion] = useState("");
  const [fecha, setFecha] = useState("");
  const [acta, setActa] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [comentarios, setComentarios] = useState("");
  const [obsLogistica, setObsLogistica] = useState("");
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [retiros, setRetiros] = useState<Linea[]>([]);
  const [seriesDe, setSeriesDe] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<"liquidar" | "reabrir" | "enviar" | null>(null);

  const cargarOT = useCallback((o: OTServidor) => {
    setOt(o);
    setAlmacenId(o.almacenId);
    setUbicacionId(o.ubicacionId ?? "");
    setServicioId(o.servicioId ?? "");
    setCliente(o.clienteNombre ?? "");
    setDocCliente(o.clienteDocumento ?? "");
    setDireccion(o.direccion ?? "");
    setFecha(o.fechaAtencion ? o.fechaAtencion.slice(0, 10) : o.estado === "PENDIENTE" ? hoyISO() : "");
    setActa(o.numeroActa ?? "");
    setConfirmacion(o.confirmacionServicio ?? "");
    setComentarios(o.comentarios ?? "");
    setObsLogistica(o.observacionLogistica ?? "");
    setLineas(aLineas(o.materiales));
    setRetiros(aLineas(o.retiros));
  }, []);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      api<{ orden: OTServidor }>(`/api/v1/ordenes/${id}`),
      api<{ empresas: { obras: { id: string; nombre: string; activo: boolean; almacenes: Omit<AlmacenOpt, "obraNombre">[] }[] }[] }>("/api/v1/estructura"),
      api<{ productos: Producto[] }>("/api/v1/productos"),
      api<{ servicios: ServicioNodo[] }>("/api/v1/servicios"),
    ]).then(([o, e, p, s]) => {
      if (!vivo) return;
      setAlmacenes((e.empresas[0]?.obras ?? []).flatMap((ob) => ob.almacenes.map((a) => ({ ...a, activo: a.activo && ob.activo, obraNombre: ob.nombre }))));
      setProductos(p.productos);
      setServicios(s.servicios);
      cargarOT(o.orden);
    }).catch((err) => avisar(err, "No se pudo cargar la liquidación")).finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [id, cargarOT]);

  // Disponible del almacén del técnico (lo que reserva esta misma liquidación no se descuenta)
  useEffect(() => {
    if (!almacenId) { setStock(new Map()); return; }
    api<{ stock: { productoId: string; ubicacionId: string; disponible: number; reservado: number; cantidad: number }[] }>(`/api/v1/stock?almacenId=${almacenId}`)
      .then((r) => setStock(new Map(r.stock.map((s) => [`${s.ubicacionId}|${s.productoId}`, s.disponible]))))
      .catch((e) => avisar(e, "No se pudo leer el stock"));
  }, [almacenId, ot?.estado]);

  const almacen = almacenes.find((a) => a.id === almacenId);
  const ubics = (almacen?.ubicaciones ?? []).filter((u) => u.activo || u.id === ubicacionId);
  const ubic = ubicacionId || almacen?.ubicaciones.find((u) => u.principal)?.id || "";
  const ruta = almacen?.ubicaciones.find((u) => u.id === ubic)?.ruta ?? "";
  const prodPorId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const servPorId = useMemo(() => new Map(servicios.map((s) => [s.id, s])), [servicios]);
  const estado = ot?.estado ?? "PENDIENTE";
  const puedeOperar = !!usuario && usuario.rol !== "CONSULTA" && (usuario.rol !== "ALMACENERO" || usuario.almacenId === almacenId);
  const esTecnico = usuario?.rol === "TECNICO";
  const logistica = esLogistica(usuario?.rol);
  // El técnico solo edita mientras está "por llenar"; en aprobación edita (corrige) logística
  const editable = puedeOperar && (estado === "PENDIENTE" || (estado === "LISTA" && logistica));
  const enAprobacion = estado === "LISTA";
  const puedeReabrir = !!usuario && (usuario.rol === "ADMIN" || usuario.rol === "SUPERVISOR") && estado === "LIQUIDADA";
  // En aprobación esta misma liquidación ya reserva su material: se suma de vuelta para no contarlo dos veces
  const propio = (pid: string) => (enAprobacion && ot?.ubicacionId === ubic ? (ot?.materiales ?? []).filter((m) => m.productoId === pid).reduce((n, m) => n + m.cantidad, 0) : 0);
  const disp = (pid: string) => (stock.get(`${ubic}|${pid}`) ?? 0) + propio(pid);

  const problemas = useMemo(() => {
    const out: string[] = [];
    if (!fecha) out.push("Falta la fecha de atención");
    if (!lineas.length && !retiros.length) out.push("Añade lo que instalaste o retiraste");
    for (const l of lineas) {
      const p = prodPorId.get(l.productoId);
      if (!p) continue;
      if (l.cantidad <= 0) out.push(`${p.nombre}: cantidad 0`);
      if (p.requiereSerie && l.series.length !== l.cantidad) out.push(`${p.nombre}: faltan series (${l.series.length}/${l.cantidad})`);
      if (editable && l.cantidad > disp(l.productoId)) out.push(`${p.nombre}: solo tienes ${disp(l.productoId)} en ${ruta}`);
    }
    for (const r of retiros) {
      const p = prodPorId.get(r.productoId);
      if (p?.requiereSerie && r.series.length !== r.cantidad) out.push(`${p.nombre} (retiro): faltan series`);
      if (r.cantidad <= 0) out.push(`${p?.nombre ?? "Retiro"}: cantidad 0`);
    }
    return out;
  }, [fecha, lineas, retiros, prodPorId, editable, stock, ubic, ruta]);

  const agregar = (pid: string) => {
    const p = prodPorId.get(pid);
    if (!p) return;
    if (lineas.some((l) => l.productoId === pid)) { toast({ title: `${p.nombre} ya está en la lista` }); return; }
    const k = clave();
    setLineas((ls) => [...ls, { key: k, productoId: pid, cantidad: p.requiereSerie ? 0 : 1, series: [] }]);
    if (p.requiereSerie) setSeriesDe(k);
  };
  const agregarRetiro = (pid: string) => {
    const p = prodPorId.get(pid);
    if (!p) return;
    if (retiros.some((l) => l.productoId === pid)) { toast({ title: `${p.nombre} ya está en retirados` }); return; }
    setRetiros((rs) => [...rs, { key: clave(), productoId: pid, cantidad: p.requiereSerie ? 0 : 1, series: [] }]);
  };
  const actualizar = (k: string, cambio: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.key === k ? { ...l, ...cambio } : l)));
  const actualizarRetiro = (k: string, cambio: Partial<Linea>) => setRetiros((rs) => rs.map((l) => (l.key === k ? { ...l, ...cambio } : l)));

  const cuerpo = () => JSON.stringify({
    almacenId, ubicacionId: ubic || null, servicioId: servicioId || null,
    clienteNombre: cliente, clienteDocumento: docCliente, direccion, fechaAtencion: fecha || null,
    numeroActa: acta, confirmacionServicio: confirmacion, comentarios,
    ...(enAprobacion ? { observacionLogistica: obsLogistica } : {}),
    materiales: lineas.filter((l) => l.cantidad > 0).map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, series: l.series })),
    retiros: retiros.filter((l) => l.cantidad > 0).map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, series: l.series })),
  });
  const guardar = async (silencioso = false) => {
    await api(`/api/v1/ordenes/${id}`, { method: "PUT", body: cuerpo() });
    const completo = await api<{ orden: OTServidor }>(`/api/v1/ordenes/${id}`);
    cargarOT(completo.orden);
    if (!silencioso) toast({ title: enAprobacion ? "Corrección guardada" : "Liquidación guardada" });
  };
  const onGuardar = async () => { setTrabajando("guardar"); try { await guardar(); } catch (e) { avisar(e, "No se pudo guardar"); } finally { setTrabajando(null); } };
  const onAccion = async (accion: Accion) => {
    setTrabajando(accion);
    try {
      if (editable && (accion === "enviar" || accion === "liquidar")) await guardar(true);
      const r = await api<{ orden: OTServidor }>(`/api/v1/ordenes/${id}`, { method: "POST", body: JSON.stringify({ accion }) });
      cargarOT(r.orden);
      toast({ title: MENSAJE[accion] });
    } catch (e) { avisar(e); } finally { setTrabajando(null); }
  };

  if (cargando) return <AppShell><PageBody><p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p></PageBody></AppShell>;
  if (!ot) return <AppShell><PageBody><p className="text-muted-foreground">No se encontró la liquidación. <Link href="/liquidaciones" className="text-primary hover:underline">Volver</Link></p></PageBody></AppShell>;

  const lineaSeries = seriesDe ? lineas.find((l) => l.key === seriesDe) : undefined;
  const rutaServicio = cadenaServicio(servPorId, servicioId).map((s) => s.nombre).join(" › ") || ot.servicioRuta;
  const unidades = lineas.reduce((s, l) => s + l.cantidad, 0);
  const boton = (accion: string, icono: React.ReactNode) => (trabajando === accion ? <Loader2 className="h-4 w-4 animate-spin" /> : icono);
  const opcionesProducto = (excluir: Linea[], soloConStock: boolean) => productos
    .filter((p) => p.activo && !excluir.some((l) => l.productoId === p.id) && (!soloConStock || disp(p.id) > 0))
    .map((p) => ({ value: p.id, label: p.nombre, sub: soloConStock ? `${p.sku} · tienes ${disp(p.id)}` : p.sku }));

  return (
    <AppShell>
      <PageBody className="print:p-0">
        {/* ── Cabecera ── */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link href={esTecnico ? "/tecnico" : "/liquidaciones"} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground print:hidden" aria-label="Volver">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">SOT</p>
              <h1 className="truncate font-mono text-[19px] font-semibold leading-tight tracking-tight">{ot.numero}</h1>
            </div>
            <StatusPill tone={ESTADO_OT[estado].tone}>{ESTADO_OT[estado].label}</StatusPill>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {estado === "LIQUIDADA" && <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir</Button>}
            {puedeReabrir && <Button size="sm" variant="outline" disabled={!!trabajando} onClick={() => setConfirmar("reabrir")}>{boton("reabrir", <RotateCcw className="h-4 w-4" />)} Reabrir</Button>}
            {editable && logistica && (
              <Button size="sm" variant="ghost" className="text-destructive" disabled={!!trabajando} onClick={() => onAccion("cancelar")}>{boton("cancelar", <Ban className="h-4 w-4" />)} Cancelar</Button>
            )}
            {editable && enAprobacion && logistica && <Button size="sm" variant="outline" disabled={!!trabajando} onClick={() => onAccion("devolver")}>{boton("devolver", <Undo2 className="h-4 w-4" />)} Devolver al técnico</Button>}
            {editable && <Button size="sm" variant="outline" disabled={!!trabajando} onClick={onGuardar}>{boton("guardar", <Save className="h-4 w-4" />)} Guardar</Button>}
            {editable && !enAprobacion && (
              <Button size="sm" disabled={!!trabajando || problemas.length > 0} title={problemas[0]} onClick={() => setConfirmar("enviar")}>{boton("enviar", <Send className="h-4 w-4" />)} Enviar a aprobación</Button>
            )}
            {editable && enAprobacion && logistica && (
              <Button size="sm" disabled={!!trabajando || problemas.length > 0} title={problemas[0]} onClick={() => setConfirmar("liquidar")}>{boton("liquidar", <CheckCheck className="h-4 w-4" />)} Validar liquidación</Button>
            )}
          </div>
        </div>

        {estado === "PENDIENTE" && (
          <div className="mb-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-[12.5px]">
            Rellena los datos del acta, lo que instalaste y lo que retiraste, y pulsa <strong>Enviar a aprobación</strong>. Logística la revisará contra el acta.
          </div>
        )}
        {enAprobacion && esTecnico && (
          <div className="mb-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px]">
            Enviada{ot.enviadaEn ? " el " + fechaDoc(ot.enviadaEn) : ""}. Logística la está revisando contra el acta; ya no puedes editarla.
          </div>
        )}
        {enAprobacion && !esTecnico && (
          <div className="mb-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px]">
            En aprobación{ot.enviadaEn ? ` desde el ${fechaDoc(ot.enviadaEn)}` : ""}: el material está reservado. Logística revisa contra el acta, corrige lo que haga falta y pulsa <strong>Validar liquidación</strong>.
          </div>
        )}
        {estado === "LIQUIDADA" && (
          <div className="mb-3 rounded-md border border-ok/30 bg-ok/10 px-3 py-2 text-[12.5px]">
            Validada el {fechaDoc(ot.liquidadaEn)}.{" "}
            {ot.movimiento && <>Lo instalado salió con <Link href={`/salidas/${ot.movimiento.id}`} className="font-mono font-semibold text-primary hover:underline">{ot.movimiento.referencia}</Link>. </>}
            {ot.movimientoRetiro && <>Lo retirado entró al almacén del técnico con <Link href={`/recepciones/${ot.movimientoRetiro.id}`} className="font-mono font-semibold text-primary hover:underline">{ot.movimientoRetiro.referencia}</Link>. </>}
            {puedeReabrir && "Para corregirla, reábrela: los movimientos se revierten."}
          </div>
        )}
        {estado === "CANCELADA" && <div className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">Liquidación cancelada. No movió stock.</div>}

        {/* ── Datos del acta ── */}
        <section className="mb-3 rounded-lg border border-border bg-card p-4">
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
            <Field label="Técnico / cuadrilla">
              <Combo
                value={almacenId}
                onChange={(v) => { setAlmacenId(v); setUbicacionId(""); setServicioId(""); setLineas((ls) => ls.map((l) => ({ ...l, series: [], cantidad: prodPorId.get(l.productoId)?.requiereSerie ? 0 : l.cantidad }))); }}
                opciones={almacenes.filter((a) => a.activo || a.id === almacenId).map((a) => ({ value: a.id, label: a.persona?.nombre ?? a.nombre, sub: a.codigo ?? undefined }))}
                disabled={!editable || estado === "PENDIENTE" || usuario?.rol === "ALMACENERO"}
                ariaLabel="Técnico o cuadrilla"
              />
            </Field>
            <Field label="Ubicación de lo instalado">
              <select className={cn(selectCorp, "font-mono")} value={ubic} disabled={!editable || !almacen} onChange={(e) => { setUbicacionId(e.target.value); setLineas((ls) => ls.map((l) => ({ ...l, series: [], cantidad: prodPorId.get(l.productoId)?.requiereSerie ? 0 : l.cantidad }))); }}>
                {ubics.map((u) => <option key={u.id} value={u.id}>{u.ruta}</option>)}
              </select>
            </Field>
            <Field label={<>Fecha de atención <span className="text-danger">*</span></>}><Input type="date" value={fecha} disabled={!editable} onChange={(e) => setFecha(e.target.value)} className="h-9" /></Field>
            <Field label="Proyecto"><Input value={almacen?.obraNombre ?? ot.obra.nombre} disabled className="h-9" /></Field>
            <Field label="Tipo de servicio" className="sm:col-span-2" hint={editable ? rutaServicio || undefined : undefined}>
              {editable
                ? <ServicioSelector servicios={servicios} obraId={almacen?.obraId} value={servicioId} onChange={setServicioId} />
                : <Input value={rutaServicio ?? "—"} disabled className="h-9" />}
            </Field>
            <Field label="Cliente / abonado"><Input value={cliente} disabled={!editable} onChange={(e) => setCliente(e.target.value)} className="h-9" /></Field>
            <Field label="DNI / RUC del cliente"><Input value={docCliente} disabled={!editable} onChange={(e) => setDocCliente(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="h-9 font-mono" /></Field>
            <Field label="Dirección" className="sm:col-span-2"><Input value={direccion} disabled={!editable} onChange={(e) => setDireccion(e.target.value)} className="h-9" /></Field>
            <Field label="Nº de acta"><Input value={acta} disabled={!editable} onChange={(e) => setActa(e.target.value)} className="h-9 font-mono" /></Field>
            <Field label="Confirmación del servicio"><Input value={confirmacion} disabled={!editable} onChange={(e) => setConfirmacion(e.target.value)} placeholder="Código de confirmación" className="h-9 font-mono" /></Field>
          </div>
          <div className="mt-3 grid gap-3 border-t border-border pt-3 md:grid-cols-2">
            <Field label="Comentarios del técnico"><Textarea rows={2} value={comentarios} disabled={!editable} onChange={(e) => setComentarios(e.target.value)} className="min-h-0 text-[13px]" /></Field>
            {(enAprobacion || estado === "LIQUIDADA" || obsLogistica) && (
              <Field label="Observación de logística (revisión contra el acta)">
                <Textarea rows={2} value={obsLogistica} disabled={!editable || !enAprobacion} onChange={(e) => setObsLogistica(e.target.value)} placeholder="Ej.: según acta eran 15 m de cable" className="min-h-0 text-[13px]" />
              </Field>
            )}
          </div>
        </section>

        {/* ── Instalado ── */}
        <section className="mb-3 rounded-lg border border-border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
            <div>
              <p className="text-[12.5px] font-semibold">Materiales y equipos instalados ({lineas.length})</p>
              <p className="text-[11.5px] text-muted-foreground">Salen de {ruta || "tu almacén"} al validar · {unidades.toLocaleString("es-PE")} unidades</p>
            </div>
            {editable && (
              <div className="w-full sm:w-72 print:hidden">
                <Combo value="" onChange={agregar} opciones={opcionesProducto(lineas, true)} placeholder="+ Añadir lo instalado…" disabled={!almacen} vacio="No tienes stock en esta ubicación" ariaLabel="Añadir material instalado" />
              </div>
            )}
          </header>
          {lineas.length === 0 ? (
            <p className="px-3 py-8 text-center text-[12.5px] text-muted-foreground">{editable ? "Añade los materiales y equipos que instalaste." : "Sin materiales instalados."}</p>
          ) : (
            <ul className="divide-y divide-border/70">
              {lineas.map((l) => {
                const p = prodPorId.get(l.productoId);
                if (!p) return null;
                const d = disp(p.id);
                return (
                  <li key={l.key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{p.nombre}</p>
                      <p className="text-[11px] text-muted-foreground"><span className="font-mono">{p.sku}</span>{editable && <> · tienes <span className={cn(l.cantidad > d && "font-semibold text-danger")}>{d}</span></>}</p>
                    </div>
                    {p.requiereSerie ? (
                      <button type="button" onClick={() => setSeriesDe(l.key)} className="inline-flex" aria-label={`Series de ${p.nombre}`}>
                        <StatusPill tone={l.series.length === l.cantidad && l.cantidad > 0 ? "ok" : "warn"}>{l.series.length === l.cantidad && l.cantidad > 0 ? "✓ " : ""}{l.series.length} serie(s)</StatusPill>
                      </button>
                    ) : editable ? (
                      <Input type="number" min={1} step={1} value={l.cantidad || ""} onChange={(e) => actualizar(l.key, { cantidad: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
                        className={cn("h-8 w-20 text-right tabular-nums", l.cantidad > d && "border-danger")} aria-label={`Cantidad de ${p.nombre}`} />
                    ) : <span className="text-[13px] font-semibold tabular-nums">{l.cantidad} {p.udm ?? ""}</span>}
                    {editable && (
                      <button type="button" onClick={() => setLineas((ls) => ls.filter((x) => x.key !== l.key))} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-danger" aria-label={`Quitar ${p.nombre}`}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ── Retirado ── */}
        <section className="rounded-lg border border-border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
            <div>
              <p className="text-[12.5px] font-semibold">Equipos retirados al cliente ({retiros.length})</p>
              <p className="text-[11.5px] text-muted-foreground">Entran a tu almacén (ubicación RETIRO) al validar. Escanea o escribe la serie.</p>
            </div>
            {editable && (
              <div className="w-full sm:w-72 print:hidden">
                <Combo value="" onChange={agregarRetiro} opciones={opcionesProducto(retiros, false)} placeholder="+ Añadir equipo retirado…" ariaLabel="Añadir equipo retirado" />
              </div>
            )}
          </header>
          {retiros.length === 0 ? (
            <p className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">{editable ? "Si retiraste algún equipo o material del cliente, añádelo aquí." : "Sin retiros."}</p>
          ) : (
            <ul className="divide-y divide-border/70">
              {retiros.map((r) => {
                const p = prodPorId.get(r.productoId);
                if (!p) return null;
                return <FilaRetiro key={r.key} linea={r} producto={p} editable={editable} onCambio={(c) => actualizarRetiro(r.key, c)} onQuitar={() => setRetiros((rs) => rs.filter((x) => x.key !== r.key))} />;
              })}
            </ul>
          )}
          {editable && problemas.length > 0 && (
            <ul className="border-t border-border px-3 py-2 text-[12px] text-warn print:hidden">{problemas.slice(0, 5).map((p) => <li key={p}>• {p}</li>)}</ul>
          )}
        </section>

        {lineaSeries && prodPorId.get(lineaSeries.productoId) && (
          <DialogoSeriesExistentes
            producto={prodPorId.get(lineaSeries.productoId)!}
            almacenId={almacenId}
            ubicacionId={ubic}
            ruta={ruta}
            seleccion={lineaSeries.series}
            ocupadas={new Set(lineas.filter((x) => x.key !== lineaSeries.key).flatMap((x) => x.series))}
            soloLectura={!editable}
            onCerrar={() => setSeriesDe(null)}
            onAceptar={(series) => { actualizar(lineaSeries.key, { series, cantidad: series.length }); setSeriesDe(null); }}
          />
        )}

        <AlertDialog open={!!confirmar} onOpenChange={(o) => { if (!o) setConfirmar(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmar === "reabrir" ? "Reabrir liquidación" : confirmar === "enviar" ? "Enviar a aprobación" : "Validar liquidación"}</AlertDialogTitle>
              <AlertDialogDescription>
                {confirmar === "reabrir"
                  ? `Se revertirán los movimientos de la SOT ${ot.numero} (lo instalado vuelve y lo retirado sale de RETIRO) y quedará en aprobación para corregirla.`
                  : confirmar === "enviar"
                    ? `La SOT ${ot.numero} pasará a logística para su revisión. Tu material quedará reservado y ya no podrás editarla.`
                    : `Se descontará lo instalado de ${ruta}${retiros.length ? " y entrará lo retirado a RETIRO" : ""}. Confirma que lo revisaste contra el acta.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={() => { const a = confirmar!; setConfirmar(null); void onAccion(a); }}>Confirmar</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageBody>
    </AppShell>
  );
}

// ─────────── Equipo retirado: serie escaneada / escrita, o cantidad ───────────
function FilaRetiro({ linea, producto, editable, onCambio, onQuitar }: {
  linea: Linea; producto: Producto; editable: boolean; onCambio: (c: Partial<Linea>) => void; onQuitar: () => void;
}) {
  const [serie, setSerie] = useState("");
  const anadir = () => {
    const nuevas = serie.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean).filter((s) => !linea.series.includes(s));
    if (!nuevas.length) return;
    const series = [...linea.series, ...nuevas];
    onCambio({ series, cantidad: series.length });
    setSerie("");
  };
  return (
    <li className="space-y-1.5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{producto.nombre}</p>
          <p className="font-mono text-[11px] text-muted-foreground">{producto.sku}</p>
        </div>
        {producto.requiereSerie ? (
          <StatusPill tone={linea.series.length > 0 ? "ok" : "warn"}>{linea.series.length} serie(s)</StatusPill>
        ) : editable ? (
          <Input type="number" min={1} step={1} value={linea.cantidad || ""} onChange={(e) => onCambio({ cantidad: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
            className="h-8 w-20 text-right tabular-nums" aria-label={`Cantidad retirada de ${producto.nombre}`} />
        ) : <span className="text-[13px] font-semibold tabular-nums">{linea.cantidad}</span>}
        {editable && (
          <button type="button" onClick={onQuitar} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-danger" aria-label={`Quitar ${producto.nombre}`}>
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {producto.requiereSerie && (
        <div className="flex flex-wrap items-center gap-1.5">
          {linea.series.map((s) => (
            <span key={s} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11.5px]">
              {s}
              {editable && (
                <button type="button" aria-label={`Quitar serie ${s}`} className="text-muted-foreground hover:text-danger"
                  onClick={() => { const series = linea.series.filter((x) => x !== s); onCambio({ series, cantidad: series.length }); }}>
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
          {editable && (
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <ScanLine className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={serie} onChange={(e) => setSerie(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); anadir(); } }}
                placeholder="Serie del equipo retirado" className="h-8 pl-8 pr-9 font-mono text-[12px]" aria-label={`Serie retirada de ${producto.nombre}`} />
              <button type="button" onClick={anadir} aria-label="Añadir serie" className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
