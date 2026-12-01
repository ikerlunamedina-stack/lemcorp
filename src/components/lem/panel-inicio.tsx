"use client";
// Página de inicio del sistema (tablero): hora y saludo, aviso destacado que rota, resumen, fila de tarjetas
// (valor, velocidad operativa, equipos, stock crítico, estado de equipos) y debajo gráficos, pendientes y accesos.
// Solo usa datos del sistema nuevo (/api/v1/panel).
import Link from "next/link";
import {
  ArrowRight, ClipboardCheck, History, Info, Network, Package, Plus, ScanBarcode, Smartphone, Truck, Upload, Warehouse,
} from "lucide-react";
import { PageBody, Panel, StatusPill } from "@/components/lem/corp";
import { useAuth } from "@/components/lem/auth-provider";
import { AvisoPrimerosPasos } from "@/components/lem/aviso-primeros-pasos";
import { esLogistica } from "@/lib/auth-shared";
import {
  CLASES, ESTADO_DOC, TIPO_OPERACION, fechaDoc,
  type ClaseDoc, type EstadoDoc, type TipoMov, type TipoOperacionDoc,
} from "@/lib/documentos-meta";
import { cn } from "@/lib/utils";
import { useDatos } from "@/lib/hooks/use-datos";
import { Esqueleto, EsqueletoFilas, EsqueletoLista } from "@/components/lem/esqueleto";
import { BarrasPorMes, ClasesABC, Ranking, type FilaMes } from "@/components/lem/graficos-inicio";
import { AvisoDestacado, Dona, RelojFecha, VelocidadOperativa, type AvisoGrande } from "@/components/lem/inicio-piezas";

interface DatosPanel {
  documentos: { tipo: TipoMov; estado: EstadoDoc; cantidad: number }[];
  ordenes: Partial<Record<"PENDIENTE" | "LISTA" | "LIQUIDADA" | "CANCELADA", number>>;
  almacenes: { principales: number; contratas: number };
  recientes: {
    id: string; tipo: TipoMov; estado: EstadoDoc; referencia: string | null; tipoOperacion: TipoOperacionDoc | null; createdAt: string;
    almacenOrigen: { nombre: string } | null; almacenDestino: { nombre: string } | null;
  }[];
  graficos: {
    valorStock: number; unidades: number; hayPrecios: boolean;
    propiedad?: { propio: { valor: number; unidades: number }; consignado: { valor: number; unidades: number } };
    almacenes: { almacenId: string; nombre: string; unidades: number; valor: number }[];
    meses: FilaMes[];
    usuarios: { usuario: string; n: number }[];
    criticos: { total: number; lista: { sku: string; nombre: string; total: number; minimo: number }[] };
    despachados: { nombre: string; udm: string | null; total: number }[];
    categorias: { nombre: string; unidades: number; valor: number }[];
    abc: { A: number; B: number; C: number };
    equipos: Partial<Record<"DISPONIBLE" | "AVERIADO" | "EN_RETIRO" | "DESPACHADO", number>>;
    velocidad: { dia: string; unidades: number; valor: number }[];
    productos: number;
    despachos: number;
  };
}

const soles = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`;

/** Tarjeta de la fila principal: título en mayúsculas pequeñas, ayuda opcional y contenido. */
export function Tarjeta({ titulo, info, className, children }: { titulo: string; info?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("flex min-h-[250px] flex-col rounded-xl border border-border bg-card p-4", className)}>
      <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {titulo}
        {info && <span title={info} className="cursor-help"><Info className="h-3.5 w-3.5 opacity-70" /></span>}
      </h3>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

export const ESTADOS_EQUIPO = [
  { k: "DISPONIBLE", label: "Disponibles", color: "var(--ok)" },
  { k: "DESPACHADO", label: "Instalados", color: "var(--chart-2)" },
  { k: "EN_RETIRO", label: "Por devolver", color: "var(--warn)" },
  { k: "AVERIADO", label: "Averiados", color: "var(--danger)" },
] as const;

const CLASE_DE_TIPO: Record<TipoMov, ClaseDoc> = { ENTRADA: "recepciones", TRANSFERENCIA: "transferencias", SALIDA: "salidas", AJUSTE: "ajustes" };
const ORDEN_CLASES: ClaseDoc[] = ["recepciones", "transferencias", "salidas"];

function saludo() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

export function PanelInicio() {
  const auth = useAuth();
  const { datos, error } = useDatos<DatosPanel & { ok: boolean; error?: string }>("/api/v1/panel");
  const logistica = esLogistica(auth.usuario?.rol);
  const puedeCrear = auth.usuario?.rol !== "CONSULTA";


  const contar = (tipo: TipoMov, estado: EstadoDoc) =>
    datos?.documentos.find((d) => d.tipo === tipo && d.estado === estado)?.cantidad ?? 0;
  const totalEstado = (estado: EstadoDoc) =>
    (datos?.documentos ?? []).filter((d) => d.estado === estado).reduce((s, d) => s + d.cantidad, 0);
  const cargando = !datos && !error;
  // Cargando: bloque gris del tamaño del número. Con error: una raya, nunca un 0 engañoso
  const num = (n: number) => (datos ? n.toLocaleString("es-PE") : cargando ? <Esqueleto className="inline-block h-[0.9em] w-10 align-middle" /> : "—");

  const nombre = auth.usuario?.nombre?.split(/\s+/)[0] ?? "";
  const g = datos?.graficos;
  // Las notas del Bloc del sistema anterior NO se muestran: no están separadas por empresa (se verían entre empresas).

  const avisos: AvisoGrande[] = [];
  if (datos && g) {
    if (g.criticos.total)
      avisos.push({ id: "criticos", titulo: "Stock bajo el mínimo", tono: "danger", href: "/productos", texto: <>{g.criticos.total} {g.criticos.total === 1 ? "producto está" : "productos están"} en o bajo su mínimo: {g.criticos.lista.slice(0, 3).map((c) => c.nombre).join(", ")}{g.criticos.total > 3 ? "…" : ""}</> });
    const porAprobar = totalEstado("EN_REVISION"), porValidar = totalEstado("LISTO");
    if (porAprobar) avisos.push({ id: "aprobar", titulo: "Por aprobar", tono: "warn", href: "/transferencias", texto: <>{porAprobar} {porAprobar === 1 ? "documento espera" : "documentos esperan"} tu aprobación</> });
    if (porValidar) avisos.push({ id: "validar", titulo: "Por validar", tono: "warn", href: "/transferencias", texto: <>{porValidar} {porValidar === 1 ? "documento aprobado falta" : "documentos aprobados faltan"} validar: el stock aún no se mueve</> });
    if (datos.ordenes.LISTA) avisos.push({ id: "sot", titulo: "Liquidaciones", tono: "warn", href: "/liquidaciones", texto: <>{datos.ordenes.LISTA} {datos.ordenes.LISTA === 1 ? "SOT enviada" : "SOT enviadas"} por los técnicos {datos.ordenes.LISTA === 1 ? "espera" : "esperan"} revisión contra el acta</> });
    if (datos.ordenes.PENDIENTE) avisos.push({ id: "sotllenar", titulo: "En campo", href: "/liquidaciones", texto: <>{datos.ordenes.PENDIENTE} SOT asignadas aún por llenar por los técnicos</> });
    if (g.equipos.EN_RETIRO) avisos.push({ id: "retiro", titulo: "Equipos por devolver", href: "/stock", texto: <>{g.equipos.EN_RETIRO} equipos retirados a clientes faltan devolver al almacén</> });
    if (g.equipos.AVERIADO) avisos.push({ id: "averiado", titulo: "Equipos averiados", tono: "danger", href: "/stock", texto: <>{g.equipos.AVERIADO} equipos marcados como averiados</> });
    if (!avisos.length) avisos.push({ id: "ok", titulo: "Todo en orden", tono: "ok", texto: "No hay pendientes ni productos bajo su mínimo" });
  }

  return (
    <PageBody>
      <AvisoPrimerosPasos />
      {/* Cabecera: hora, saludo, aviso destacado y resumen */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col justify-center py-2">
          <RelojFecha />
          <h1 className="mt-2 text-[30px] font-bold leading-tight tracking-tight">{saludo()}{nombre ? `, ${nombre}` : ""}</h1>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            Centro de control logístico{auth.usuario?.empresaNombre ? ` · ${auth.usuario.empresaNombre}` : ""}{auth.usuario?.almacenNombre ? ` · ${auth.usuario.almacenNombre}` : ""}
          </p>
          {puedeCrear && (
            <Link
              href="/transferencias/nuevo"
              className="mt-4 inline-flex h-9 w-fit items-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" /> Nueva transferencia
            </Link>
          )}
        </div>
        {datos ? <AvisoDestacado avisos={avisos} /> : <Esqueleto className="h-full min-h-[190px] w-full rounded-xl" />}
        <section className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Resumen</h3>
          <ul className="space-y-2.5">
            {[
              { icon: Package, n: g?.productos, t: "productos en catálogo", href: "/productos" },
              { icon: ScanBarcode, n: g ? ESTADOS_EQUIPO.reduce((s, e) => s + (g.equipos[e.k] ?? 0), 0) : undefined, t: "equipos con serie", href: "/stock" },
              { icon: Truck, n: g?.despachos, t: "despachos a cuadrillas", href: "/transferencias" },
              { icon: ClipboardCheck, n: datos ? totalEstado("EN_REVISION") + totalEstado("LISTO") : undefined, t: "documentos por aprobar o validar", href: "/transferencias" },
              { icon: Smartphone, n: datos?.ordenes.LISTA ?? (datos ? 0 : undefined), t: "SOT en aprobación", href: "/liquidaciones" },
            ].map((f) => (
              <li key={f.t}>
                <Link href={f.href} className="group flex items-baseline gap-2.5">
                  <f.icon className="h-4 w-4 shrink-0 translate-y-[2px] text-muted-foreground group-hover:text-primary" />
                  <span className="text-[19px] font-semibold leading-none tabular-nums">
                    {f.n !== undefined ? f.n.toLocaleString("es-PE") : cargando ? <Esqueleto className="inline-block h-4 w-10" /> : "—"}
                  </span>
                  <span className="truncate text-[12.5px] text-muted-foreground group-hover:text-foreground">{f.t}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          No se pudo cargar el resumen: {error}
        </div>
      )}

      {/* Fila principal de tarjetas */}
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        <Tarjeta titulo={g?.hayPrecios === false ? "Unidades en stock" : "Valor total stock"} info="Stock físico de todos los almacenes por el precio de cada producto, separado en propio (de la empresa) y consignado (del operador)">
          {g ? (
            <>
              <p className="text-[26px] font-semibold leading-none tracking-tight tabular-nums">
                {g.hayPrecios ? <><span className="mr-1 text-[14px] font-normal text-muted-foreground">S/</span>{Math.round(g.valorStock).toLocaleString("es-PE")}</> : g.unidades.toLocaleString("es-PE")}
              </p>
              <div className="mt-4 space-y-1.5 border-t border-border pt-3 text-[12.5px]">
                {(["propio", "consignado"] as const).map((k) => {
                  const v = g.propiedad?.[k] ?? { valor: 0, unidades: 0 };
                  return (
                    <p key={k} className="flex justify-between">
                      <span className="text-muted-foreground">{k === "propio" ? "Propio" : "Consignado"}</span>
                      <span className="font-medium tabular-nums">{g.hayPrecios ? `S/ ${Math.round(v.valor).toLocaleString("es-PE")}` : `${v.unidades.toLocaleString("es-PE")} und`}</span>
                    </p>
                  );
                })}
                <p className="flex justify-between"><span className="text-muted-foreground">Unidades físicas</span><span className="font-medium tabular-nums">{g.unidades.toLocaleString("es-PE")}</span></p>
              </div>
            </>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>

        <Tarjeta titulo="Velocidad operativa" info="Unidades despachadas a las cuadrillas (consignación entregada validada) por día" className="md:col-span-2">
          {g ? <VelocidadOperativa serie={g.velocidad} /> : <Esqueleto className="h-full min-h-[190px] w-full rounded-md" />}
        </Tarjeta>

        <Tarjeta titulo="Equipos en stock" info="Equipos con número de serie disponibles en los almacenes y cuadrillas">
          {g ? (
            <>
              <p className="text-[26px] font-semibold leading-none tabular-nums">
                {(g.equipos.DISPONIBLE ?? 0).toLocaleString("es-PE")}<span className="ml-1.5 text-[12.5px] font-normal text-muted-foreground">equipos</span>
              </p>
              <p className="mt-2 text-[12px] text-muted-foreground">Disponibles, trazables por serie</p>
              <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 border-t border-border pt-2 text-[11.5px]">
                {ESTADOS_EQUIPO.filter((e) => e.k !== "DESPACHADO").map((e) => (
                  <span key={e.k} className="inline-flex items-center gap-1 text-muted-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ background: e.color }} />{e.label}: <b className="font-semibold text-foreground tabular-nums">{g.equipos[e.k] ?? 0}</b>
                  </span>
                ))}
              </div>
            </>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>

        <Tarjeta titulo="Stock crítico" info="Productos con stock físico en o bajo su mínimo">
          {g ? (
            <>
              <p className="text-[26px] font-semibold leading-none tabular-nums">
                <span className={cn(g.criticos.total ? "text-danger" : "")}>{g.criticos.total}</span>
                <span className="ml-1.5 text-[12.5px] font-normal text-muted-foreground">{g.criticos.total === 1 ? "producto" : "productos"}</span>
              </p>
              <p className="mt-2 text-[12px] text-muted-foreground">Bajo del mínimo de stock</p>
              <ul className="mt-auto space-y-1 border-t border-border pt-2 text-[12px]">
                {g.criticos.lista.slice(0, 3).map((c) => (
                  <li key={c.sku} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate" title={c.nombre}>{c.nombre}</span>
                    <span className={cn("shrink-0 font-semibold tabular-nums", c.total === 0 ? "text-danger" : "text-warn")}>{c.total}/{c.minimo}</span>
                  </li>
                ))}
                {g.criticos.total > 3 && <li className="text-muted-foreground">+{g.criticos.total - 3} más…</li>}
                {!g.criticos.total && <li className="text-muted-foreground">Todo sobre su mínimo</li>}
              </ul>
            </>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>

        <Tarjeta titulo="Estado de equipos">
          {g ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4">
              <Dona
                centro={ESTADOS_EQUIPO.reduce((s, e) => s + (g.equipos[e.k] ?? 0), 0).toLocaleString("es-PE")} sub="total"
                partes={ESTADOS_EQUIPO.map((e) => ({ valor: g.equipos[e.k] ?? 0, color: e.color }))}
              />
              <ul className="w-full space-y-1 text-[12px]">
                {ESTADOS_EQUIPO.map((e) => (
                  <li key={e.k} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 rounded-full" style={{ background: e.color }} />{e.label}</span>
                    <span className="font-medium tabular-nums">{(g.equipos[e.k] ?? 0).toLocaleString("es-PE")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <EsqueletoLista filas={3} alto="h-6" />}
        </Tarjeta>
      </div>

      {/* Gráficos */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Documentos validados por mes" className="lg:col-span-2">
          {g ? <BarrasPorMes meses={g.meses} /> : <Esqueleto className="h-[256px] w-full rounded-md" />}
        </Panel>
        <Panel title={g?.hayPrecios === false ? "Stock por almacén (unidades)" : "Stock por almacén (valor)"}>
          {g ? (
            <Ranking
              vacio="Todavía no hay stock registrado"
              filas={g.almacenes.map((a) => ({
                nombre: a.nombre,
                valor: g.hayPrecios ? a.valor : a.unidades,
                texto: g.hayPrecios ? soles(a.valor) : a.unidades.toLocaleString("es-PE"),
              }))}
            />
          ) : <EsqueletoLista filas={6} alto="h-7" />}
        </Panel>
      </div>

      {/* Lo que más sale, valor por categoría y ABC */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Lo que más sale · 90 días">
          {g ? (
            <Ranking
              vacio="Sin salidas validadas en los últimos 90 días"
              filas={g.despachados.map((d) => ({ nombre: d.nombre, valor: d.total, texto: `${d.total.toLocaleString("es-PE")} ${d.udm?.toLowerCase() ?? "und"}` }))}
            />
          ) : <EsqueletoLista filas={5} alto="h-7" />}
        </Panel>
        <Panel title={g?.hayPrecios === false ? "Stock por categoría (unidades)" : "Valor por categoría"}>
          {g ? (
            <Ranking
              vacio="Todavía no hay stock registrado"
              filas={g.categorias.map((c) => ({
                nombre: c.nombre,
                valor: g.hayPrecios ? c.valor : c.unidades,
                texto: g.hayPrecios ? soles(c.valor) : c.unidades.toLocaleString("es-PE"),
              }))}
            />
          ) : <EsqueletoLista filas={5} alto="h-7" />}
        </Panel>
        <Panel title="Clasificación ABC del stock">
          {g ? <ClasesABC abc={g.abc} /> : <EsqueletoLista filas={3} alto="h-8" />}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* Pendientes por tipo de documento */}
        <Panel title="Documentos pendientes" className="lg:col-span-2" flush>
          <div className="divide-y divide-border">
            {ORDEN_CLASES.map((c) => {
              const cfg = CLASES[c];
              const Icono = cfg.icon;
              return (
                <div key={c} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Link href={`/${c}`} className="flex min-w-[170px] flex-1 items-center gap-2.5 text-[13px] font-medium hover:text-primary">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-muted-foreground"><Icono className="h-4 w-4" /></span>
                    {cfg.titulo}
                  </Link>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["BORRADOR", "EN_REVISION", "LISTO"] as const).map((e) => {
                      const n = contar(cfg.tipo, e);
                      return (
                        <StatusPill key={e} tone={n > 0 ? ESTADO_DOC[e].tone : "neutral"} className={cn(n === 0 && "opacity-50")}>
                          {ESTADO_DOC[e].label}: {datos ? n : cargando ? <Esqueleto className="ml-0.5 inline-block h-2.5 w-3 align-middle" /> : "—"}
                        </StatusPill>
                      );
                    })}
                  </div>
                  {puedeCrear && (
                    <Link href={`/${c}/nuevo`} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[12px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground">
                      <Plus className="h-3.5 w-3.5" /> Nuevo
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Quién registra más */}
        <Panel title="Operaciones por usuario · 90 días">
          {g ? (
            <Ranking
              vacio="Sin documentos en los últimos 90 días"
              filas={g.usuarios.map((x) => ({ nombre: x.usuario, valor: x.n, texto: x.n.toLocaleString("es-PE") }))}
            />
          ) : <EsqueletoLista filas={5} alto="h-7" />}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
      {/* Últimos documentos */}
      <Panel title="Últimos documentos" className="lg:col-span-2" flush>
        {cargando ? (
          <table className="w-full"><tbody><EsqueletoFilas columnas={5} filas={6} /></tbody></table>
        ) : !datos ? (
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">—</p>
        ) : !datos.recientes.length ? (
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Todavía no hay documentos. Empieza con una recepción del material que te llega.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2">Referencia</th>
                  <th className="px-4 py-2">Operación</th>
                  <th className="hidden px-4 py-2 md:table-cell">Origen → Destino</th>
                  <th className="px-4 py-2">Fecha</th>
                  <th className="px-4 py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {datos.recientes.map((d) => (
                  <tr key={d.id} className="anim-aparecer border-b border-border last:border-0 hover:bg-accent/40">
                    <td className="px-4 py-2">
                      <Link href={`/${CLASE_DE_TIPO[d.tipo]}/${d.id}`} className="font-mono font-semibold text-primary hover:underline">{d.referencia}</Link>
                    </td>
                    <td className="px-4 py-2">{d.tipoOperacion ? TIPO_OPERACION[d.tipoOperacion] : CLASES[CLASE_DE_TIPO[d.tipo]].singular}</td>
                    <td className="hidden px-4 py-2 text-muted-foreground md:table-cell">
                      {d.almacenOrigen?.nombre ?? "—"} → {d.almacenDestino?.nombre ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums">{fechaDoc(d.createdAt)}</td>
                    <td className="px-4 py-2"><StatusPill tone={ESTADO_DOC[d.estado].tone}>{ESTADO_DOC[d.estado].label}</StatusPill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

        {/* Accesos rápidos */}
        <Panel title="Accesos rápidos" bodyClassName="grid gap-1.5 p-2">
          {[
            { href: "/stock", label: "Stock por almacén", desc: "Centros de distribución y cuadrillas", icon: Warehouse, ver: true },
            { href: "/liquidaciones", label: "Liquidaciones", desc: "SOT por llenar, en aprobación y liquidadas", icon: ClipboardCheck, ver: true },
            { href: "/productos", label: "Productos", desc: "Catálogo de materiales y equipos", icon: Package, ver: true },
            { href: "/kardex", label: "Kardex", desc: "Entradas, salidas y saldo por producto", icon: History, ver: true },
            { href: "/liquidaciones/cargar", label: "Cargar SOT", desc: "Carga masiva desde Excel", icon: Upload, ver: logistica },
            { href: "/estructura", label: "Proyectos y almacenes", desc: "Zonas, técnicos y ubicaciones", icon: Network, ver: auth.usuario?.rol === "ADMIN" },
          ].filter((a) => a.ver).map((a) => (
            <Link key={a.label} href={a.href} className="group flex items-center gap-2.5 rounded-md px-2 py-2 transition-colors hover:bg-accent">
              <a.icon className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium leading-5">{a.label}</span>
                <span className="block truncate text-[11.5px] text-muted-foreground">{a.desc}</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </Link>
          ))}
        </Panel>
      </div>
    </PageBody>
  );
}
