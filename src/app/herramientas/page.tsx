"use client";
// Herramientas y EPP: qué tiene cada técnico y desde cuándo (productos con categoría "Herramientas…" o "EPP…").
// Se entregan con una transferencia (el técnico confirma) y las herramientas se devuelven con "Devolver herramientas".
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, PackagePlus, Undo2 } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { PageBody, StatusPill } from "@/components/lem/corp";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { fechaDoc } from "@/lib/documentos-meta";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

type Tipo = "HERRAMIENTA" | "EPP";
interface Item { productoId: string; nombre: string; sku: string; tipo: Tipo; cantidad: number; series: string[]; desde: string | null; dias: number | null }
interface Tecnico { almacenId: string; nombre: string; zona: string | null; inactivo: boolean; items: Item[] }
interface Prod { productoId: string; nombre: string; sku: string; tipo: Tipo; enAlmacenes: number; enTecnicos: number; tecnicos: number }
interface Datos { ok: boolean; error?: string; hayProductos: boolean; tecnicos: Tecnico[]; productos: Prod[] }

const n = (x: number) => x.toLocaleString("es-PE");

export default function HerramientasPage() {
  const { usuario } = useAuth();
  const logistica = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const { datos, error, cargando, recargar } = useDatos<Datos>("/api/v1/herramientas");
  const [vista, setVista] = useState<"tecnicos" | "productos">("tecnicos");
  const inactivos = (datos?.tecnicos ?? []).filter((t) => t.inactivo && t.items.some((i) => i.tipo === "HERRAMIENTA"));

  const pill = (k: "tecnicos" | "productos", texto: string, cuenta?: number) => (
    <button
      type="button" onClick={() => setVista(k)} aria-pressed={vista === k}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors", vista === k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
    >
      {texto}{cuenta !== undefined && <span className={cn("tabular-nums", vista === k ? "text-background/70" : "text-muted-foreground/80")}>{cuenta}</span>}
    </button>
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Reportes</p>
          <h1 className="text-[18px] font-bold tracking-tight">Herramientas y EPP</h1>
          <p className="text-[12px] text-muted-foreground">Qué herramienta y equipo de protección tiene cada técnico y desde cuándo.</p>
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}

        {cargando ? (
          <EsqueletoLista filas={3} alto="h-24" />
        ) : datos && !datos.hayProductos ? (
          <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center text-[13px] text-muted-foreground">
            <p>Todavía no hay productos de herramientas o EPP.</p>
            <p className="mt-1">
              En <Link href="/productos" className="font-medium text-primary hover:underline">Productos</Link>, ponles la categoría
              <b className="text-foreground"> Herramientas</b> (escaleras, fusionadoras, medidores… se devuelven) o
              <b className="text-foreground"> EPP</b> (casco, guantes, arnés… se entregan). Luego se entregan al técnico con una transferencia.
            </p>
          </div>
        ) : datos ? (
          <>
            {inactivos.length > 0 && (
              <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">
                <b>{inactivos.length} técnico{inactivos.length === 1 ? "" : "s"} dado{inactivos.length === 1 ? "" : "s"} de baja</b> todavía tiene{inactivos.length === 1 ? "" : "n"} herramientas: {inactivos.map((t) => t.nombre).join(", ")}.
              </p>
            )}
            <div className="mb-3 flex flex-wrap items-center gap-1 border-b border-border pb-3">
              {pill("tecnicos", "Por técnico", datos.tecnicos.length)}
              {pill("productos", "Por herramienta", datos.productos.length)}
            </div>

            {vista === "tecnicos" ? (
              datos.tecnicos.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-[13px] text-muted-foreground">Ningún técnico tiene herramientas ni EPP en este momento.</p>
              ) : (
                <div className="space-y-3">
                  {datos.tecnicos.map((t) => <TarjetaTecnico key={t.almacenId} t={t} puede={logistica} onHecho={() => { olvidarDatos("/api/v1/herramientas"); recargar(); }} />)}
                </div>
              )
            ) : (
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <table className="w-full text-[12.5px]">
                  <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                    <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
                      <th className="text-left">Producto</th><th className="text-left">Tipo</th>
                      <th className="text-right">En almacenes</th><th className="text-right">En técnicos</th><th className="text-right">Técnicos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {datos.productos.map((p) => (
                      <tr key={p.productoId} className="[&>td]:px-3 [&>td]:py-2">
                        <td><span className="block">{p.nombre}</span><span className="block font-mono text-[11px] text-muted-foreground">{p.sku}</span></td>
                        <td className="text-muted-foreground">{p.tipo === "EPP" ? "EPP" : "Herramienta"}</td>
                        <td className="text-right tabular-nums">{n(p.enAlmacenes)}</td>
                        <td className="text-right font-semibold tabular-nums">{n(p.enTecnicos)}</td>
                        <td className="text-right tabular-nums text-muted-foreground">{n(p.tecnicos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </PageBody>
    </AppShell>
  );
}

function TarjetaTecnico({ t, puede, onHecho }: { t: Tecnico; puede: boolean; onHecho: () => void }) {
  const router = useRouter();
  const [creando, setCreando] = useState(false);
  const herramientas = t.items.filter((i) => i.tipo === "HERRAMIENTA").reduce((s, i) => s + i.cantidad, 0);

  const devolver = async () => {
    setCreando(true);
    try {
      const r = await fetch("/api/v1/herramientas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ almacenId: t.almacenId }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      toast({ title: `Devolución ${j.documento.referencia} creada en borrador`, description: "Revísala, complétala y envíala a revisión." });
      onHecho();
      router.push(`/transferencias/${j.documento.id}`);
    } catch (e) {
      toast({ title: "No se pudo crear la devolución", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setCreando(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 truncate text-[14px] font-semibold">
            {t.nombre} {t.inactivo && <StatusPill tone="danger">Dado de baja</StatusPill>}
          </p>
          <p className="text-[12px] text-muted-foreground">{t.zona ?? "Sin zona"}</p>
        </div>
        {puede && (
          <div className="flex gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={`/stock/${t.almacenId}`}><PackagePlus className="h-4 w-4" /> Entregar</Link>
            </Button>
            {herramientas > 0 && (
              <Button size="sm" variant={t.inactivo ? "default" : "outline"} disabled={creando} onClick={devolver}>
                {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} Devolver herramientas
              </Button>
            )}
          </div>
        )}
      </header>
      <ul className="divide-y divide-border">
        {t.items.map((i) => (
          <li key={i.productoId} className="flex items-center gap-3 px-4 py-2 text-[12.5px]">
            <span className="w-24 shrink-0 text-[11.5px] text-muted-foreground">{i.tipo === "EPP" ? "EPP" : "Herramienta"}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{i.nombre}</span>
              {i.series.length > 0 && <span className="block truncate font-mono text-[11px] text-muted-foreground">{i.series.join(", ")}</span>}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">{n(i.cantidad)}</span>
            <span className="hidden w-28 shrink-0 text-right text-[11.5px] text-muted-foreground sm:block">{i.desde ? `desde ${fechaDoc(i.desde)}` : "—"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
