// Esqueletos de carga: bloques grises con brillo que ocupan el mismo sitio que el contenido real,
// para que la pantalla no "salte" cuando llegan los datos (en vez de un texto "Cargando…").
import { cn } from "@/lib/utils";

/** Bloque suelto. Dale alto y ancho con clases (h-4 w-32…). Es un <span> para poder ir dentro de textos. */
export function Esqueleto({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={cn("esqueleto block h-4", className)} style={style} />;
}

// Anchos variados y fijos (no aleatorios: el servidor y el navegador pintan lo mismo)
const ANCHOS = ["72%", "55%", "84%", "46%", "64%", "78%", "52%", "68%"];

/** Filas de tabla con la misma altura que las filas reales. */
export function EsqueletoFilas({ filas = 8, columnas, dense }: { filas?: number; columnas: number; dense?: boolean }) {
  return (
    <>
      {Array.from({ length: filas }, (_, f) => (
        <tr key={f} className="border-b border-border/70 last:border-0" aria-hidden>
          {Array.from({ length: columnas }, (_, c) => (
            <td key={c} className={cn("px-3", dense ? "py-1.5" : "py-2")}>
              <div className="flex h-5 items-center">
                <Esqueleto className="h-3" style={{ width: ANCHOS[(f + c * 3) % ANCHOS.length], opacity: 1 - f * 0.07 }} />
              </div>
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Tarjeta tipo KPI (etiqueta + número). */
export function EsqueletoTarjeta({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-lg border border-border bg-card p-4", className)} aria-hidden>
      <Esqueleto className="h-3 w-24" />
      <Esqueleto className="mt-3 h-7 w-16" />
      <Esqueleto className="mt-2 h-3 w-32" />
    </div>
  );
}

/** Pantalla completa genérica: título, tarjetas y una tabla. Se ve mientras llega una pantalla nueva. */
export function EsqueletoPagina() {
  return (
    <div className="px-4 pb-8 pt-3 sm:px-6 lg:px-8" role="status" aria-label="Cargando">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <Esqueleto className="h-6 w-56" />
          <Esqueleto className="mt-2 h-3.5 w-80 max-w-[70vw]" />
        </div>
        <Esqueleto className="h-9 w-36" />
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <EsqueletoTarjeta key={i} />)}
      </div>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <Esqueleto className="h-8 w-64" />
          <Esqueleto className="ml-auto h-8 w-8" />
        </div>
        <table className="w-full">
          <tbody>
            <EsqueletoFilas columnas={5} filas={8} />
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Lista de bloques (tarjetas o filas sueltas), p. ej. SOT del técnico o árbol de almacenes. */
export function EsqueletoLista({ filas = 5, alto = "h-10", className }: { filas?: number; alto?: string; className?: string }) {
  return (
    <div className={cn("grid gap-2", className)} role="status" aria-label="Cargando">
      {Array.from({ length: filas }, (_, i) => (
        <Esqueleto key={i} className={cn("w-full rounded-lg", alto)} style={{ opacity: 1 - i * 0.1 }} />
      ))}
    </div>
  );
}
