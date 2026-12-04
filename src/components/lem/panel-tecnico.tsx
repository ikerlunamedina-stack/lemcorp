"use client";
// Inicio del técnico (/tecnico): el MISMO diseño que el Inicio de la empresa (panel-inicio.tsx), con sus datos y sin lo
// que no le toca (transferencias, documentos de la empresa). Arriba: hora, saludo, aviso destacado y resumen. Luego la
// fila de tarjetas (valor de su stock, SOT liquidadas por día, equipos, hoy y estado de equipos) y abajo sus SOT,
// sus pedidos, su bloc de notas y lo que tiene por devolver. En el celular todo va en una columna.
import { useState } from "react";
import Link from "next/link";
import { ChevronRight, ClipboardList, MapPin, Package, PackagePlus, ScanBarcode, Smartphone, Undo2 } from "lucide-react";
import { useAuth } from "@/components/lem/auth-provider";
import { PageBody, Panel, StatusPill } from "@/components/lem/corp";
import { Esqueleto, EsqueletoLista } from "@/components/lem/esqueleto";
import { AvisoDestacado, Dona, RelojFecha, VelocidadOperativa, type AvisoGrande } from "@/components/lem/inicio-piezas";
import { BlocNotas, HoyHorario } from "@/components/lem/inicio-tecnico";
import { TarjetaAsistencia } from "@/components/lem/marcar-asistencia";
import { MisEquiposTecnico } from "@/components/lem/mis-equipos-tecnico";
import { Tarjeta } from "@/components/lem/panel-inicio";
import { DialogoReabastecimiento, PanelReabastecimiento } from "@/components/lem/reabastecimiento-tecnico";
import { ESTADO_OT, fechaDoc, type EstadoOTDoc } from "@/lib/documentos-meta";
import { useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

interface FilaStock { productoId: string; ubicacion: string; cantidad: number; precio: number | null; propiedad: "PROPIO" | "CONSIGNADO"; equiposConSerie: number }
interface OT {
  id: string; numero: string; estado: EstadoOTDoc; clienteNombre: string | null; direccion: string | null;
  enviadaEn: string | null; liquidadaEn: string | null; servicio: { nombre: string } | null;
}
interface AvisoApi { id: string; titulo: string; detalle: string; n: number; tono: "warn" | "info" | "danger" | "neutral" }

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const EQUIPOS = [
  { k: "disponibles", label: "En mi stock", color: "var(--ok)" },
  { k: "porDevolver", label: "Por devolver", color: "var(--warn)" },
  { k: "averiados", label: "Averiados", color: "var(--danger)" },
] as const;
const n = (x: number) => x.toLocaleString("es-PE");
const soles = (x: number) => `S/ ${Math.round(x).toLocaleString("es-PE")}`;
const ubic = (ruta: string) => ruta.toUpperCase().split("/").pop() ?? "";
const claveDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function saludo() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}
/** "ARIAS VERA ALONSO FRANCISCO" → "Arias" (para el saludo, como el Inicio usa el primer nombre) */
const primerNombre = (nombre: string) => {
  const p = nombre.trim().split(/\s+/)[0] ?? "";
  return p.charAt(0).toUpperCase() + p.slice(1).toLocaleLowerCase("es-PE");
};

export function PanelTecnico() {
  const { usuario } = useAuth();
  const almacenId = usuario?.almacenId ?? "";
  const { datos: dStock } = useDatos<{ ok: boolean; error?: string; stock: FilaStock[] }>(almacenId ? `/api/v1/stock?almacenId=${almacenId}` : null);
  const { datos: dOrd } = useDatos<{ ok: boolean; error?: string; ordenes: OT[] }>(almacenId ? `/api/v1/ordenes?almacenId=${almacenId}` : null);
  const { datos: dAv } = useDatos<{ ok: boolean; error?: string; avisos: AvisoApi[] }>("/api/v1/avisos");
  const [pidiendo, setPidiendo] = useState(false);
  const [verLiquidadas, setVerLiquidadas] = useState(false);

  // ── Su stock: valor, propio/consignado, unidades y equipos por ubicación ──
  const filas = (dStock?.stock ?? []).filter((f) => f.cantidad > 0);
  const enPoder = filas.filter((f) => !["RETIRO", "AVERIADOS"].includes(ubic(f.ubicacion)));
  const valorDe = (l: FilaStock[]) => l.reduce((s, f) => s + f.cantidad * (f.precio ?? 0), 0);
  const unidadesDe = (l: FilaStock[]) => l.reduce((s, f) => s + f.cantidad, 0);
  const hayPrecios = enPoder.some((f) => (f.precio ?? 0) > 0);
  const propio = enPoder.filter((f) => f.propiedad === "PROPIO"), consignado = enPoder.filter((f) => f.propiedad !== "PROPIO");
  const equipos = {
    disponibles: enPoder.reduce((s, f) => s + f.equiposConSerie, 0),
    porDevolver: filas.filter((f) => ubic(f.ubicacion) === "RETIRO").reduce((s, f) => s + Math.max(f.equiposConSerie, 0), 0),
    averiados: filas.filter((f) => ubic(f.ubicacion) === "AVERIADOS").reduce((s, f) => s + f.equiposConSerie, 0),
  };
  const totalEquipos = equipos.disponibles + equipos.porDevolver + equipos.averiados;
  const productos = new Set(enPoder.map((f) => f.productoId)).size;

  // ── Sus SOT ──
  const ordenes = dOrd?.ordenes ?? [];
  const porLlenar = ordenes.filter((o) => o.estado === "PENDIENTE");
  const enAprobacion = ordenes.filter((o) => o.estado === "LISTA");
  const liquidadas = ordenes.filter((o) => o.estado === "LIQUIDADA");
  const serie = (() => {
    const m = new Map<string, number>();
    for (const o of liquidadas) if (o.liquidadaEn) { const k = claveDia(new Date(o.liquidadaEn)); m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m].map(([dia, unidades]) => ({ dia, unidades, valor: 0 }));
  })();

  // ── Aviso destacado: lo pendiente del técnico ──
  const avisos: AvisoGrande[] = [];
  if (dAv && dStock && dOrd) {
    for (const a of dAv.avisos) avisos.push({ id: a.id, titulo: a.titulo, texto: a.detalle, tono: a.tono === "info" ? "warn" : a.tono === "neutral" ? undefined : a.tono });
    if (equipos.porDevolver) avisos.push({ id: "devolver", titulo: "Equipos por devolver", tono: "warn", texto: `${n(equipos.porDevolver)} ${equipos.porDevolver === 1 ? "equipo retirado" : "equipos retirados"} a clientes falta devolver al almacén` });
    if (enAprobacion.length) avisos.push({ id: "aprob", titulo: "En aprobación", texto: `${enAprobacion.length} ${enAprobacion.length === 1 ? "SOT enviada espera" : "SOT enviadas esperan"} la revisión de logística` });
    if (!avisos.length) avisos.push({ id: "ok", titulo: "Todo en orden", tono: "ok", texto: "No tienes SOT por llenar ni material por recibir" });
  }
  const listo = !!dStock && !!dOrd;
  const num = (x: number) => (listo ? n(x) : <Esqueleto className="inline-block h-4 w-8" />);

  return (
    <PageBody>
      {/* Cabecera: hora, saludo, aviso destacado y resumen (como el Inicio) */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-center py-1 lg:py-2">
          <RelojFecha />
          <h1 className="mt-2 text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">{saludo()}{usuario?.nombre ? `, ${primerNombre(usuario.nombre)}` : ""}</h1>
          <p className="mt-1 text-[13.5px] text-muted-foreground">Tu almacén{usuario?.almacenNombre ? ` · ${usuario.almacenNombre}` : ""}</p>
          {almacenId && (
            <button
              type="button" onClick={() => setPidiendo(true)}
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-[13.5px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 sm:h-9 sm:w-fit"
            >
              <PackagePlus className="h-4 w-4" /> Pedir reabastecimiento
            </button>
          )}
        </div>
        {listo && dAv ? <AvisoDestacado avisos={avisos} /> : <Esqueleto className="h-full min-h-[150px] w-full rounded-xl lg:min-h-[190px]" />}
        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Resumen</h3>
          <ul className="space-y-2.5">
            {[
              { icon: Package, v: productos, t: "productos en mi stock", href: `/stock/${almacenId}` },
              { icon: ScanBarcode, v: equipos.disponibles, t: "equipos con serie", href: `/stock/${almacenId}` },
              { icon: ClipboardList, v: porLlenar.length, t: "SOT por llenar", href: "#mis-sot" },
              { icon: Smartphone, v: enAprobacion.length, t: "SOT en aprobación", href: "#mis-sot" },
              { icon: Undo2, v: equipos.porDevolver, t: "equipos por devolver", href: "#por-devolver" },
            ].map((f) => (
              <li key={f.t}>
                <Link href={f.href} className="group flex items-baseline gap-2.5">
                  <f.icon className="h-4 w-4 shrink-0 translate-y-[2px] text-muted-foreground group-hover:text-primary" />
                  <span className="text-[19px] font-semibold leading-none tabular-nums">{num(f.v)}</span>
                  <span className="truncate text-[12.5px] text-muted-foreground group-hover:text-foreground">{f.t}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Asistencia: marcar entrada / salida con ubicación (solo el propio técnico, no "Ver como técnico") */}
      {usuario?.rol === "TECNICO" && <TarjetaAsistencia compacta className="mt-4 lg:max-w-xl" />}

      {/* Fila de tarjetas (mismo diseño que el Inicio) */}
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        <Tarjeta titulo={hayPrecios || !listo ? "Valor de mi stock" : "Unidades en mi stock"} info="Material en tu poder por el precio de cada producto, separado en propio (de la empresa) y consignado (del operador). No cuenta lo retirado a clientes." className="min-h-0 md:min-h-[250px]">
          {listo ? (
            <>
              <p className="text-[26px] font-semibold leading-none tracking-tight tabular-nums">
                {hayPrecios ? <><span className="mr-1 text-[14px] font-normal text-muted-foreground">S/</span>{Math.round(valorDe(enPoder)).toLocaleString("es-PE")}</> : n(unidadesDe(enPoder))}
              </p>
              <div className="mt-4 space-y-1.5 border-t border-border pt-3 text-[12.5px]">
                {[{ t: "Propio", l: propio }, { t: "Consignado", l: consignado }].map((x) => (
                  <p key={x.t} className="flex justify-between">
                    <span className="text-muted-foreground">{x.t}</span>
                    <span className="font-medium tabular-nums">{hayPrecios ? soles(valorDe(x.l)) : `${n(unidadesDe(x.l))} und`}</span>
                  </p>
                ))}
                <p className="flex justify-between"><span className="text-muted-foreground">Unidades físicas</span><span className="font-medium tabular-nums">{n(unidadesDe(enPoder))}</span></p>
              </div>
              <Link href={`/stock/${almacenId}`} className="mt-auto inline-flex items-center gap-1 pt-3 text-[12.5px] font-medium text-primary hover:underline">Ver mi stock <ChevronRight className="h-3.5 w-3.5" /></Link>
            </>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>

        <Tarjeta titulo="Mi ritmo" info="SOT que te liquidaron por día" className="md:col-span-2">
          {dOrd ? <VelocidadOperativa serie={serie} etiqueta="SOT liquidadas" nombre="SOT" total={(u) => `${n(u)} SOT`} /> : <Esqueleto className="h-full min-h-[190px] w-full rounded-md" />}
        </Tarjeta>

        <Tarjeta titulo="Equipos en mi poder" info="Equipos con número de serie en tu stock" className="min-h-0 md:min-h-[250px]">
          {listo ? (
            <>
              <p className="text-[26px] font-semibold leading-none tabular-nums">{n(equipos.disponibles)}<span className="ml-1.5 text-[12.5px] font-normal text-muted-foreground">equipos</span></p>
              <p className="mt-2 text-[12px] text-muted-foreground">Listos para instalar, trazables por serie</p>
              <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 border-t border-border pt-2 text-[11.5px]">
                {EQUIPOS.filter((e) => e.k !== "disponibles").map((e) => (
                  <span key={e.k} className="inline-flex items-center gap-1 text-muted-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ background: e.color }} />{e.label}: <b className="font-semibold text-foreground tabular-nums">{equipos[e.k]}</b>
                  </span>
                ))}
              </div>
            </>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>

        <Tarjeta titulo={`Hoy · ${DIAS[new Date().getDay()]}`} info="Tu horario de hoy: las actividades con alarma suenan en tu equipo a su hora" className="min-h-0 md:min-h-[250px]">
          <HoyHorario enTarjeta />
        </Tarjeta>

        <Tarjeta titulo="Estado de equipos" className="min-h-0 md:min-h-[250px]">
          {listo ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4">
              <Dona centro={n(totalEquipos)} sub="total" partes={EQUIPOS.map((e) => ({ valor: equipos[e.k], color: e.color }))} />
              <ul className="w-full space-y-1 text-[12px]">
                {EQUIPOS.map((e) => (
                  <li key={e.k} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 rounded-full" style={{ background: e.color }} />{e.label}</span>
                    <span className="font-medium tabular-nums">{n(equipos[e.k])}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>
      </div>

      {/* Sus SOT, sus pedidos y su bloc de notas */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div id="mis-sot" className="scroll-mt-16 lg:col-span-2">
          <Panel title="Mis SOT" flush>
            {!dOrd ? <div className="p-4"><EsqueletoLista filas={3} alto="h-14" /></div> : (
              <div className="divide-y divide-border">
                <GrupoSOT titulo="Por llenar" lista={porLlenar} vacio="Todo al día: no tienes SOT por llenar." />
                {enAprobacion.length > 0 && <GrupoSOT titulo="En aprobación" lista={enAprobacion} />}
                {liquidadas.length > 0 && (
                  <div className="px-4 py-3">
                    <button type="button" onClick={() => setVerLiquidadas((v) => !v)} className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground">
                      Liquidadas · {liquidadas.length} {verLiquidadas ? "▾" : "▸"}
                    </button>
                    {verLiquidadas && <ul className="mt-2 space-y-2">{liquidadas.slice(0, 30).map((o) => <FilaSOT key={o.id} o={o} />)}</ul>}
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Mis pedidos de material"><PanelReabastecimiento sinBoton /></Panel>
          <BlocNotas />
        </div>
      </div>

      {almacenId && <div id="por-devolver" className="mt-4 scroll-mt-16"><MisEquiposTecnico almacenId={almacenId} /></div>}

      {!almacenId && usuario && (
        <p className="mt-6 text-center text-[13px] text-muted-foreground">Tu usuario no tiene un almacén asignado. Pide a tu administrador que te lo asigne.</p>
      )}
      <DialogoReabastecimiento abierto={pidiendo} onCerrar={() => setPidiendo(false)} onEnviado={() => window.dispatchEvent(new Event("pirwa-reabastecimiento"))} />
    </PageBody>
  );
}

function GrupoSOT({ titulo, lista, vacio }: { titulo: string; lista: OT[]; vacio?: string }) {
  return (
    <div className="px-4 py-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{titulo} · {lista.length}</p>
      {lista.length === 0 ? <p className="text-[12.5px] text-muted-foreground">{vacio}</p> : <ul className="space-y-2">{lista.map((o) => <FilaSOT key={o.id} o={o} />)}</ul>}
    </div>
  );
}

function FilaSOT({ o }: { o: OT }) {
  return (
    <li>
      <Link href={`/liquidaciones/${o.id}`} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5 transition-[background-color,transform] duration-150 hover:bg-accent/50 active:scale-[0.99]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[14px] font-semibold">{o.numero}</span>
            <StatusPill tone={ESTADO_OT[o.estado].tone}>{ESTADO_OT[o.estado].label}</StatusPill>
          </div>
          <p className="mt-0.5 truncate text-[13px]">{o.clienteNombre ?? "Cliente sin nombre"}</p>
          {o.direccion && <p className={cn("flex items-center gap-1 truncate text-[12px] text-muted-foreground")}><MapPin className="h-3 w-3 shrink-0" />{o.direccion}</p>}
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            {o.servicio?.nombre ?? "Sin servicio"}
            {o.estado === "LISTA" && o.enviadaEn && ` · enviada ${fechaDoc(o.enviadaEn)}`}
            {o.estado === "LIQUIDADA" && o.liquidadaEn && ` · liquidada ${fechaDoc(o.liquidadaEn)}`}
          </p>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}
