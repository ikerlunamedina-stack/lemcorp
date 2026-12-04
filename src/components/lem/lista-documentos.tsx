"use client";
// Lista de documentos de una clase (Recepciones, Transferencias, Salidas, Ajustes):
// filtros por estado, buscador, columnas configurables, selección múltiple con exportación.
import { useEffect, useMemo, useState } from "react";
import { useDatos } from "@/lib/hooks/use-datos";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCheck, Copy, Download, FileSpreadsheet, Plus, X } from "lucide-react";
import { ValidarMasivo } from "@/components/lem/validar-masivo";
import { useAuth } from "@/components/lem/auth-provider";
import { AvatarIniciales, DataTable, PageBody, PageHeader, StatusPill, type Columna } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import {
  CLASES, ESTADO_DOC, MOTIVO_AJUSTE, TIPO_OPERACION, descargarCsv, fechaDoc,
  type ClaseDoc, type EstadoDoc, type MotivoAjusteDoc, type TipoOperacionDoc,
} from "@/lib/documentos-meta";
import { cn } from "@/lib/utils";

interface DocFila {
  id: string;
  referencia: string | null;
  estado: EstadoDoc;
  tipoOperacion: TipoOperacionDoc | null;
  motivoAjuste: MotivoAjusteDoc | null;
  documento: string | null;
  numeroPedido: string | null;
  fechaTraslado: string | null;
  createdAt: string;
  usuario: string | null;
  obra: { nombre: string };
  almacenOrigen: { nombre: string } | null;
  almacenDestino: { nombre: string } | null;
  ubicacionOrigen: { ruta: string } | null;
  ubicacionDestino: { ruta: string } | null;
  socio: { nombre: string } | null;
  _count: { items: number };
}

type Filtro = "TODAS" | EstadoDoc;
const FILTROS: Filtro[] = ["TODAS", "BORRADOR", "EN_REVISION", "LISTO", "HECHO", "CANCELADO"];

export function ListaDocumentos({ clase }: { clase: ClaseDoc }) {
  const cfg = CLASES[clase];
  const router = useRouter();
  const { usuario } = useAuth();
  const { datos, error, recargar } = useDatos<{ ok: boolean; error?: string; documentos: DocFila[] }>(`/api/v1/documentos?clase=${clase}`);
  const docs = datos?.documentos ?? (error ? [] : null);
  const [filtro, setFiltro] = useState<Filtro>("TODAS");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [validando, setValidando] = useState(false);

  useEffect(() => {
    if (error) toast({ title: `No se pudieron cargar las ${cfg.titulo.toLowerCase()}`, description: error, variant: "destructive" });
  }, [error, cfg.titulo]);

  const conteo = useMemo(() => {
    const c: Record<Filtro, number> = { TODAS: 0, BORRADOR: 0, EN_REVISION: 0, LISTO: 0, HECHO: 0, CANCELADO: 0 };
    for (const d of docs ?? []) { c.TODAS++; c[d.estado]++; }
    return c;
  }, [docs]);
  const filas = useMemo(() => (docs ?? []).filter((d) => filtro === "TODAS" || d.estado === filtro), [docs, filtro]);
  const puedeCrear = !!usuario && usuario.rol !== "CONSULTA" && !(clase === "ajustes" && usuario.rol === "ALMACENERO");

  const almacenAfectado = (d: DocFila) => d.almacenOrigen?.nombre ?? d.almacenDestino?.nombre ?? "—";
  const ubicAfectada = (d: DocFila) => d.ubicacionOrigen?.ruta ?? d.ubicacionDestino?.ruta ?? "—";

  const columnas: Columna<DocFila>[] = [
    {
      id: "ref", header: "Referencia", hideable: false, sortValue: (d) => d.referencia ?? "",
      cell: (d) => <Link href={`/${clase}/${d.id}`} className="font-mono text-[12.5px] font-semibold text-primary hover:underline" onClick={(e) => e.stopPropagation()}>{d.referencia ?? "—"}</Link>,
    },
    clase === "ajustes"
      ? { id: "estado", header: "Estado", sortValue: (d) => d.estado, cell: (d) => <StatusPill tone={ESTADO_DOC[d.estado].tone}>{ESTADO_DOC[d.estado].label}</StatusPill> }
      : { id: "tipo", header: "Tipo de movimiento", sortValue: (d) => d.tipoOperacion ?? "", cell: (d) => (d.tipoOperacion ? TIPO_OPERACION[d.tipoOperacion] : "—") },
    ...(clase === "ajustes"
      ? ([
          { id: "almacen", header: "Almacén afectado", sortValue: almacenAfectado, cell: (d) => <span className="block max-w-[240px] truncate">{almacenAfectado(d)}</span> },
          { id: "ubic", header: "Ubicación afectada", sortValue: ubicAfectada, cell: (d) => <span className="font-mono text-[11.5px]">{ubicAfectada(d)}</span> },
          { id: "sentido", header: "Sentido", sortValue: (d) => (d.almacenDestino ? 0 : 1), cell: (d) => d.almacenDestino ? <StatusPill tone="ok">Ingreso (+)</StatusPill> : <StatusPill tone="danger">Salida (−)</StatusPill> },
          { id: "motivo", header: "Motivo", sortValue: (d) => d.motivoAjuste ?? "", cell: (d) => (d.motivoAjuste ? MOTIVO_AJUSTE[d.motivoAjuste] : "—") },
        ] as Columna<DocFila>[])
      : ([
          { id: "obra", header: "Proyecto / Obra", sortValue: (d) => d.obra.nombre, cell: (d) => <span className="text-muted-foreground">{d.obra.nombre}</span> },
          { id: "guia", header: "Guía remisión", sortValue: (d) => d.documento ?? "", cell: (d) => <span className="font-mono text-[12px]">{d.documento ?? "—"}</span> },
          ...(clase === "recepciones" ? [{ id: "pedido", header: "Orden de compra", sortValue: (d: DocFila) => d.numeroPedido ?? "", cell: (d: DocFila) => d.numeroPedido ?? "—" }] : []),
          ...(clase !== "transferencias" ? [{ id: "socio", header: clase === "recepciones" ? "Cliente / Proveedor" : "Cliente", sortValue: (d: DocFila) => d.socio?.nombre ?? "", cell: (d: DocFila) => d.socio?.nombre ?? "—" }] : []),
          ...(cfg.origen ? [
            { id: "origen", header: "Almacén origen", sortValue: (d: DocFila) => d.almacenOrigen?.nombre ?? "", cell: (d: DocFila) => <span className="block max-w-[220px] truncate">{d.almacenOrigen?.nombre ?? "—"}</span> },
            { id: "ubicO", header: "Ubic. origen", sortValue: (d: DocFila) => d.ubicacionOrigen?.ruta ?? "", cell: (d: DocFila) => <span className="font-mono text-[11.5px]">{d.ubicacionOrigen?.ruta ?? "—"}</span> },
          ] : []),
          ...(cfg.destino ? [
            { id: "destino", header: "Almacén destino", sortValue: (d: DocFila) => d.almacenDestino?.nombre ?? "", cell: (d: DocFila) => <span className="block max-w-[220px] truncate">{d.almacenDestino?.nombre ?? "—"}</span> },
            { id: "ubicD", header: "Ubic. destino", hidden: cfg.origen, sortValue: (d: DocFila) => d.ubicacionDestino?.ruta ?? "", cell: (d: DocFila) => <span className="font-mono text-[11.5px]">{d.ubicacionDestino?.ruta ?? "—"}</span> },
          ] : []),
        ] as Columna<DocFila>[])),
    { id: "items", header: "Productos", align: "right", hidden: true, sortValue: (d) => d._count.items, cell: (d) => d._count.items },
    { id: "fecha", header: clase === "ajustes" ? "Fecha" : "Fecha traslado", sortValue: (d) => d.fechaTraslado ?? d.createdAt, cell: (d) => <span className="tabular-nums">{fechaDoc(d.fechaTraslado ?? d.createdAt)}</span> },
    ...(clase !== "ajustes" ? [{ id: "estado", header: "Estado", sortValue: (d: DocFila) => d.estado, cell: (d: DocFila) => <StatusPill tone={ESTADO_DOC[d.estado].tone}>{ESTADO_DOC[d.estado].label}</StatusPill> }] : []),
    {
      id: "resp", header: "Responsable", sortValue: (d) => d.usuario ?? "",
      cell: (d) => d.usuario ? <span className="flex items-center gap-2"><AvatarIniciales nombre={d.usuario} /><span className="truncate">{d.usuario}</span></span> : "—",
    },
  ];

  const seleccionados = (docs ?? []).filter((d) => sel.has(d.id));
  const pendientesSel = seleccionados.filter((d) => d.estado === "BORRADOR" || d.estado === "EN_REVISION" || d.estado === "LISTO");
  const puedeValidar = !!usuario && usuario.rol !== "CONSULTA" && usuario.rol !== "TECNICO" && clase !== "ajustes";
  const exportar = (lista: DocFila[]) => {
    descargarCsv(
      `${clase}-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Referencia", "Tipo", "Estado", "Obra", "Guía", "Pedido", "Socio", "Almacén origen", "Ubic. origen", "Almacén destino", "Ubic. destino", "Productos", "Fecha", "Responsable"],
      lista.map((d) => [
        d.referencia, d.tipoOperacion ? TIPO_OPERACION[d.tipoOperacion] : "", ESTADO_DOC[d.estado].label, d.obra.nombre, d.documento, d.numeroPedido,
        d.socio?.nombre, d.almacenOrigen?.nombre, d.ubicacionOrigen?.ruta, d.almacenDestino?.nombre, d.ubicacionDestino?.ruta,
        d._count.items, fechaDoc(d.fechaTraslado ?? d.createdAt), d.usuario,
      ]),
    );
  };
  const copiar = async () => {
    const texto = seleccionados.map((d) => `${d.referencia}\t${ESTADO_DOC[d.estado].label}\t${d.almacenOrigen?.nombre ?? ""}\t${d.almacenDestino?.nombre ?? ""}`).join("\n");
    try { await navigator.clipboard.writeText(texto); toast({ title: `${seleccionados.length} documento(s) copiados` }); } catch { /* sin portapapeles */ }
  };

  return (
    <PageBody>
      <PageHeader
        icon={cfg.icon}
        title={cfg.titulo}
        description={cfg.descripcion + " El stock se mueve al validar el documento."}
        actions={
          <>
            {sel.size > 0 ? (
              <>
                <span className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary/15 px-2.5 text-[12px] font-semibold">
                  {sel.size} seleccionado(s)
                  <button type="button" onClick={() => setSel(new Set())} aria-label="Quitar selección" className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                </span>
                {puedeValidar && (
                  <Button size="sm" disabled={!pendientesSel.length} title={pendientesSel.length ? undefined : "Los seleccionados ya están validados o cancelados"} onClick={() => setValidando(true)}>
                    <CheckCheck className="h-4 w-4" /> Validar seleccionados{pendientesSel.length ? ` (${pendientesSel.length})` : ""}
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => exportar(seleccionados)}><Download className="h-4 w-4" /> Exportar seleccionados</Button>
                <Button variant="outline" size="sm" onClick={copiar}><Copy className="h-4 w-4" /> Copiar</Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" disabled={!filas.length} onClick={() => exportar(filas)}><Download className="h-4 w-4" /> Exportar</Button>
                {cfg.importar && <Button asChild variant="outline" size="sm"><Link href={cfg.importar}><FileSpreadsheet className="h-4 w-4" /> Importar</Link></Button>}
              </>
            )}
            {puedeCrear && <Button asChild size="sm"><Link href={`/${clase}/nuevo`}><Plus className="h-4 w-4" /> Crear</Link></Button>}
          </>
        }
      />

      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar por estado">
        {FILTROS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filtro === f}
            onClick={() => setFiltro(f)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors",
              filtro === f ? "border-primary/40 bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {f === "TODAS" ? "Todas" : ESTADO_DOC[f].label}
            <span className="rounded bg-muted px-1 text-[11px] tabular-nums">{conteo[f]}</span>
          </button>
        ))}
      </div>

      <DataTable
        columns={columnas}
        rows={filas}
        loading={docs === null}
        getRowId={(d) => d.id}
        onRowClick={(d) => router.push(`/${clase}/${d.id}`)}
        defaultSort={{ id: "ref", dir: "desc" }}
        pageSizes={[50, 100, 200]}
        seleccion={{ ids: sel, onChange: setSel }}
        search={{
          placeholder: "Buscar referencia, guía, almacén, socio…",
          match: (d, q) => [d.referencia, d.documento, d.numeroPedido, d.almacenOrigen?.nombre, d.almacenDestino?.nombre, d.socio?.nombre, d.usuario].some((v) => v?.toLowerCase().includes(q)),
        }}
        emptyMessage={<span>Aún no hay {cfg.titulo.toLowerCase()}.{puedeCrear && <> Pulsa <strong className="text-foreground">Crear</strong> para registrar la primera.</>}</span>}
        dense
      />
      {validando && (
        <ValidarMasivo
          clase={clase}
          ids={pendientesSel.map((d) => d.id)}
          onCerrar={() => setValidando(false)}
          onListo={(validados) => { recargar(); if (validados.length) setSel((s) => new Set([...s].filter((id) => !validados.includes(id)))); }}
        />
      )}
    </PageBody>
  );
}
