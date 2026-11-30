"use client";
// En la vista del técnico (celular): lo que tiene que devolver (equipos retirados en casa del cliente)
// y las herramientas / EPP que tiene a su cargo. Solo lectura: sale de su propio stock.
import { useEffect, useState } from "react";
import { HardHat, Undo2 } from "lucide-react";

interface Fila { productoId: string; ubicacionId: string; ubicacion: string; nombre: string; categoria: string | null; cantidad: number; udm: string | null }
interface Serie { serie: string; productoId: string; ubicacionId: string }

const norm = (s: string | null) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const esHerramienta = (c: string | null) => norm(c).startsWith("HERRAMIENTA") || norm(c).startsWith("EPP");
const n = (x: number) => x.toLocaleString("es-PE");

export function MisEquiposTecnico({ almacenId }: { almacenId: string }) {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [series, setSeries] = useState<Serie[]>([]);
  useEffect(() => {
    let vivo = true;
    Promise.all([
      fetch(`/api/v1/stock?almacenId=${almacenId}`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/v1/stock/series?almacenId=${almacenId}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({ series: [] })),
    ]).then(([st, se]) => {
      if (!vivo) return;
      setFilas((st.stock ?? []).filter((f: Fila) => f.cantidad > 0));
      setSeries(se.series ?? []);
    }).catch(() => { if (vivo) setFilas([]); });
    return () => { vivo = false; };
  }, [almacenId]);

  if (!filas) return null;
  const retirados = filas.filter((f) => f.ubicacion.toUpperCase().endsWith("/RETIRO"));
  const herramientas = filas.filter((f) => esHerramienta(f.categoria) && !f.ubicacion.toUpperCase().endsWith("/RETIRO"));
  if (!retirados.length && !herramientas.length) return null;
  const seriesDe = (f: Fila) => series.filter((s) => s.productoId === f.productoId && s.ubicacionId === f.ubicacionId).map((s) => s.serie);

  return (
    <div className="mb-5 space-y-4">
      {retirados.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Undo2 className="h-3.5 w-3.5" /> Por devolver al almacén · {n(retirados.reduce((s, f) => s + f.cantidad, 0))}
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card text-[13px]">
            {retirados.map((f) => (
              <li key={`${f.productoId}-${f.ubicacion}`} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate">{f.nombre}</span>
                  {seriesDe(f).length > 0 && <span className="block truncate font-mono text-[11px] text-muted-foreground">{seriesDe(f).join(", ")}</span>}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{n(f.cantidad)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11.5px] text-muted-foreground">Equipos retirados en casa de clientes: entrégalos en tu almacén de zona.</p>
        </section>
      )}
      {herramientas.length > 0 && (
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
            <HardHat className="h-3.5 w-3.5" /> Mis herramientas y EPP
          </h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-card text-[13px]">
            {herramientas.map((f) => (
              <li key={`${f.productoId}-${f.ubicacion}`} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate">{f.nombre}</span>
                  {seriesDe(f).length > 0 && <span className="block truncate font-mono text-[11px] text-muted-foreground">{seriesDe(f).join(", ")}</span>}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{n(f.cantidad)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
