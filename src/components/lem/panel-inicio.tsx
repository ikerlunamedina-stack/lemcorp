"use client";
// Página de inicio del sistema (tablero): indicadores, gráficos (documentos por mes, stock por almacén,
// operaciones por usuario), pendientes, últimos documentos y accesos rápidos.
// Solo usa datos del sistema nuevo (/api/v1/panel).
import Link from "next/link";
import {
  ArrowRight, ClipboardCheck, Coins, History, LayoutDashboard, Network, Package, Plus, Smartphone, Upload, Warehouse,
} from "lucide-react";
import { KpiCard, PageBody, PageHeader, Panel, StatusPill } from "@/components/lem/corp";
import { useAuth } from "@/components/lem/auth-provider";
import { esLogistica } from "@/lib/auth-shared";
import {
  CLASES, ESTADO_DOC, TIPO_OPERACION, fechaDoc,
  type ClaseDoc, type EstadoDoc, type TipoMov, type TipoOperacionDoc,
} from "@/lib/documentos-meta";
import { cn } from "@/lib/utils";
import { useDatos } from "@/lib/hooks/use-datos";
import { Esqueleto, EsqueletoFilas, EsqueletoLista } from "@/components/lem/esqueleto";
import { Avisos, BarrasPorMes, ClasesABC, EstadoEquipos, Ranking, type Aviso, type FilaMes } from "@/components/lem/graficos-inicio";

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
    almacenes: { almacenId: string; nombre: string; unidades: number; valor: number }[];
    meses: FilaMes[];
    usuarios: { usuario: string; n: number }[];
    criticos: { total: number; lista: { sku: string; nombre: string; total: number; minimo: number }[] };
    despachados: { nombre: string; udm: string | null; total: number }[];
    categorias: { nombre: string; unidades: number; valor: number }[];
    abc: { A: number; B: number; C: number };
    equipos: Partial<Record<"DISPONIBLE" | "AVERIADO" | "EN_RETIRO" | "DESPACHADO", number>>;
  };
}

const soles = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`;

const CLASE_DE_TIPO: Record<TipoMov, ClaseDoc> = { ENTRADA: "recepciones", TRANSFERENCIA: "transferencias", SALIDA: "salidas", AJUSTE: "ajustes" };
const ORDEN_CLASES: ClaseDoc[] = ["recepciones", "transferencias", "salidas", "ajustes"];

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

  const avisos: Aviso[] = [];
  if (datos && g) {
    if (g.criticos.total)
      avisos.push({ id: "criticos", tono: "danger", href: "/productos", texto: <>{g.criticos.total} {g.criticos.total === 1 ? "producto está" : "productos están"} en o bajo su mínimo: {g.criticos.lista.slice(0, 3).map((c) => c.nombre).join(", ")}{g.criticos.total > 3 ? "…" : ""}</> });
    const porAprobar = totalEstado("EN_REVISION"), porValidar = totalEstado("LISTO");
    if (porAprobar) avisos.push({ id: "aprobar", tono: "warn", href: "/transferencias", texto: <>{porAprobar} {porAprobar === 1 ? "documento espera" : "documentos esperan"} aprobación</> });
    if (porValidar) avisos.push({ id: "validar", tono: "warn", href: "/transferencias", texto: <>{porValidar} {porValidar === 1 ? "documento aprobado falta" : "documentos aprobados faltan"} validar (el stock aún no se mueve)</> });
    if (datos.ordenes.LISTA) avisos.push({ id: "sot", tono: "warn", href: "/liquidaciones", texto: <>{datos.ordenes.LISTA} SOT enviadas por los técnicos esperan revisión</> });
    if (g.equipos.EN_RETIRO) avisos.push({ id: "retiro", href: "/stock", texto: <>{g.equipos.EN_RETIRO} equipos retirados a clientes faltan devolver al almacén</> });
    if (g.equipos.AVERIADO) avisos.push({ id: "averiado", href: "/stock", texto: <>{g.equipos.AVERIADO} equipos marcados como averiados</> });
    if (!avisos.length) avisos.push({ id: "ok", tono: "ok", texto: "Todo en orden: no hay pendientes ni productos bajo su mínimo" });
  }

  return (
    <PageBody>
      <PageHeader
        icon={LayoutDashboard}
        title={`${saludo()}${nombre ? `, ${nombre}` : ""}`}
        description={`${auth.usuario?.empresaNombre ?? ""}${auth.usuario?.almacenNombre ? ` · ${auth.usuario.almacenNombre}` : ""} — lo que está pendiente hoy`}
        actions={puedeCrear && (
          <Link
            href="/transferencias/nuevo"
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" /> Nueva transferencia
          </Link>
        )}
      />

      {error && (
        <div className="mb-4 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          No se pudo cargar el resumen: {error}
        </div>
      )}

      {avisos.length > 0 ? <Avisos avisos={avisos} /> : cargando && <Esqueleto className="mb-4 h-11 w-full rounded-lg" />}

      {/* Indicadores */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label={g?.hayPrecios === false ? "Unidades en stock" : "Valor del stock"} accent="primary" icon={Coins}
          value={g ? (g.hayPrecios ? soles(g.valorStock) : g.unidades.toLocaleString("es-PE")) : num(0)}
          info="Suma del stock físico de todos los almacenes por el precio de cada producto"
          sub={g ? <>{g.unidades.toLocaleString("es-PE")} unidades físicas</> : "—"}
        />
        <KpiCard
          label="Por aprobar" icon={ClipboardCheck}
          value={num(totalEstado("EN_REVISION"))}
          info="Documentos enviados a revisión que esperan aprobación"
          sub={<>{num(totalEstado("LISTO"))} aprobados, falta validar</>}
        />
        <KpiCard
          label="SOT en aprobación" icon={Smartphone}
          value={num(datos?.ordenes.LISTA ?? 0)}
          info="Liquidaciones enviadas por los técnicos que logística debe revisar contra el acta"
          sub={<>{num(datos?.ordenes.PENDIENTE ?? 0)} por llenar por los técnicos</>}
        />
        <KpiCard
          label="Almacenes" icon={Warehouse}
          value={num(datos?.almacenes.principales ?? 0)}
          sub={<>{num(datos?.almacenes.contratas ?? 0)} cuadrillas / contratas</>}
        />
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

      {/* Stock crítico, lo que más sale y valor por categoría */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title={`Stock crítico${g?.criticos.total ? ` · ${g.criticos.total}` : ""}`} flush>
          {!g ? <EsqueletoLista filas={5} alto="h-7" className="p-4" /> : !g.criticos.total ? (
            <p className="px-4 py-8 text-center text-[12.5px] text-muted-foreground">Ningún producto está en o bajo su mínimo</p>
          ) : (
            <ul className="divide-y divide-border">
              {g.criticos.lista.map((c) => (
                <li key={c.sku} className="anim-aparecer flex items-center justify-between gap-3 px-4 py-2 text-[12.5px]">
                  <span className="min-w-0">
                    <span className="block truncate" title={c.nombre}>{c.nombre}</span>
                    <span className="block font-mono text-[11px] text-muted-foreground">{c.sku}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className={cn("font-semibold", c.total === 0 ? "text-danger" : "text-warn")}>{c.total.toLocaleString("es-PE")}</span>
                    <span className="text-muted-foreground"> / mín. {c.minimo.toLocaleString("es-PE")}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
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
      </div>

      {/* Clasificación ABC y equipos con serie */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel title="Clasificación ABC del stock">
          {g ? <ClasesABC abc={g.abc} /> : <EsqueletoLista filas={3} alto="h-8" />}
        </Panel>
        <Panel title="Equipos con serie">
          {g ? <EstadoEquipos equipos={g.equipos} /> : <EsqueletoLista filas={3} alto="h-8" />}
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
