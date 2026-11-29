"use client";
// Gráficos del Inicio, con la paleta sobria del sistema (--chart-*): cobre, piedra, arena.
// - BarrasPorMes: documentos validados por mes (recepciones, transferencias, salidas).
// - Ranking: barras horizontales en HTML (nombres legibles, sin cortar), para almacenes o usuarios.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

export interface FilaMes { mes: string; ENTRADA: number; TRANSFERENCIA: number; SALIDA: number; AJUSTE: number }

const SERIES = [
  { clave: "ENTRADA", nombre: "Recepciones", color: "var(--chart-1)" },
  { clave: "TRANSFERENCIA", nombre: "Transferencias", color: "var(--chart-2)" },
  { clave: "SALIDA", nombre: "Salidas", color: "var(--chart-3)" },
] as const;

function nombreMes(m: string) {
  const [a, mm] = m.split("-").map(Number);
  return new Date(a, mm - 1, 1).toLocaleDateString("es-PE", { month: "short" }).replace(".", "");
}

export function BarrasPorMes({ meses }: { meses: FilaMes[] }) {
  const vacio = meses.every((f) => !f.ENTRADA && !f.TRANSFERENCIA && !f.SALIDA);
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
        {SERIES.map((s) => (
          <span key={s.clave} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} /> {s.nombre}
          </span>
        ))}
      </div>
      <div className="relative h-[230px]">
        {vacio && (
          <p className="absolute inset-0 z-10 flex items-center justify-center text-[12.5px] text-muted-foreground">
            Aún no hay documentos validados en los últimos meses
          </p>
        )}
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={meses.map((f) => ({ ...f, etiqueta: nombreMes(f.mes) }))} barGap={3} barCategoryGap="28%" margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11.5 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
            <Tooltip
              cursor={{ fill: "var(--accent)", opacity: 0.5 }}
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--foreground)" }}
              labelStyle={{ color: "var(--muted-foreground)", marginBottom: 2, textTransform: "capitalize" }}
            />
            {SERIES.map((s) => (
              <Bar key={s.clave} dataKey={s.clave} name={s.nombre} fill={s.color} radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive animationDuration={500} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Barras horizontales: nombre, barra proporcional y valor. */
export function Ranking({ filas, vacio, className }: {
  filas: { nombre: string; valor: number; texto: string }[];
  vacio: string;
  className?: string;
}) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  if (!filas.length) return <p className="py-8 text-center text-[12.5px] text-muted-foreground">{vacio}</p>;
  return (
    <ul className={cn("space-y-3", className)}>
      {filas.map((f, i) => (
        <li key={f.nombre} className="anim-aparecer">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[12.5px]">
            <span className="min-w-0 truncate" title={f.nombre}>{f.nombre}</span>
            <span className="shrink-0 font-medium tabular-nums">{f.texto}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-accent">
            <div
              className="h-full rounded-full transition-[width] duration-500 ease-out"
              style={{ width: `${Math.max(2, (f.valor / max) * 100)}%`, background: i === 0 ? "var(--chart-1)" : "var(--chart-2)" }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
