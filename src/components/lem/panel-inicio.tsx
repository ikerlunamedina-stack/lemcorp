"use client";
// Página de inicio del sistema: qué hay pendiente (documentos y SOT), accesos rápidos y últimos documentos.
// Solo usa datos del sistema nuevo (/api/v1/panel).
import Link from "next/link";
import {
  ArrowRight, ClipboardCheck, History, LayoutDashboard, Network, Package, Plus, Smartphone, Upload, Warehouse,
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
import { Esqueleto, EsqueletoFilas } from "@/components/lem/esqueleto";

interface DatosPanel {
  documentos: { tipo: TipoMov; estado: EstadoDoc; cantidad: number }[];
  ordenes: Partial<Record<"PENDIENTE" | "LISTA" | "LIQUIDADA" | "CANCELADA", number>>;
  almacenes: { principales: number; contratas: number };
  recientes: {
    id: string; tipo: TipoMov; estado: EstadoDoc; referencia: string | null; tipoOperacion: TipoOperacionDoc | null; createdAt: string;
    almacenOrigen: { nombre: string } | null; almacenDestino: { nombre: string } | null;
  }[];
}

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

      {/* Indicadores */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Por aprobar" accent="warn" icon={ClipboardCheck}
          value={num(totalEstado("EN_REVISION"))}
          info="Documentos enviados a revisión que esperan aprobación"
          sub="Documentos en revisión"
        />
        <KpiCard
          label="Por validar" accent="primary" icon={ClipboardCheck}
          value={num(totalEstado("LISTO"))}
          info="Documentos aprobados: al validarlos se mueve el stock"
          sub="Aprobados, falta validar"
        />
        <KpiCard
          label="SOT en aprobación" accent="danger" icon={Smartphone}
          value={num(datos?.ordenes.LISTA ?? 0)}
          info="Liquidaciones enviadas por los técnicos que logística debe revisar contra el acta"
          sub={<>{num(datos?.ordenes.PENDIENTE ?? 0)} por llenar por los técnicos</>}
        />
        <KpiCard
          label="Almacenes" accent="ok" icon={Warehouse}
          value={num(datos?.almacenes.principales ?? 0)}
          sub={<>{num(datos?.almacenes.contratas ?? 0)} cuadrillas / contratas</>}
        />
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

      {/* Últimos documentos */}
      <Panel title="Últimos documentos" className="mt-4" flush>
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
    </PageBody>
  );
}
