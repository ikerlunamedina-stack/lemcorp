"use client";
// Gráficos del Inicio, con la paleta sobria del sistema (--chart-*): cobre, piedra, arena.
// - BarrasPorMes: documentos validados por mes (recepciones, transferencias, salidas).
// - Ranking: barras horizontales en HTML (nombres legibles, sin cortar), para almacenes o usuarios.
// - Avisos (franja rotativa), ClasesABC y EstadoEquipos.
import { useEffect, useState } from "react";
import Link from "next/link";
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

// ─────────── Avisos rotativos ───────────
export interface Aviso { id: string; texto: React.ReactNode; href?: string; tono?: "neutral" | "warn" | "danger" | "ok" }

const TONO_AVISO = { neutral: "bg-primary", warn: "bg-warn", danger: "bg-danger", ok: "bg-ok" } as const;

/** Franja de avisos: cambia sola cada 6 s (se detiene con el mouse encima) y se puede elegir con los puntos. */
export function Avisos({ avisos }: { avisos: Aviso[] }) {
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const n = avisos.length;
  useEffect(() => {
    if (n <= 1 || pausa) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [n, pausa]);
  if (!n) return null;
  const a = avisos[i % n];
  const contenido = (
    <span key={a.id} className="anim-aparecer flex min-w-0 items-center gap-2.5">
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", TONO_AVISO[a.tono ?? "neutral"])} />
      <span className="min-w-0 truncate">{a.texto}</span>
    </span>
  );
  return (
    <div
      className="mb-4 flex h-11 items-center gap-3 rounded-lg border border-border bg-card px-4 text-[13px]"
      onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)}
      role="status" aria-live="polite"
    >
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Avisos</span>
      <span className="h-4 w-px shrink-0 bg-border" />
      {a.href ? <Link href={a.href} className="flex min-w-0 flex-1 hover:text-primary">{contenido}</Link> : <span className="flex min-w-0 flex-1">{contenido}</span>}
      {n > 1 && (
        <span className="flex shrink-0 items-center gap-1">
          {avisos.map((x, k) => (
            <button
              key={x.id} type="button" aria-label={`Aviso ${k + 1} de ${n}`} onClick={() => setI(k)}
              className={cn("h-1.5 rounded-full transition-all", k === i % n ? "w-4 bg-foreground/70" : "w-1.5 bg-foreground/20 hover:bg-foreground/40")}
            />
          ))}
        </span>
      )}
    </div>
  );
}

// ─────────── Clasificación ABC ───────────
export function ClasesABC({ abc }: { abc: { A: number; B: number; C: number } }) {
  const total = abc.A + abc.B + abc.C;
  if (!total) return <p className="py-8 text-center text-[12.5px] text-muted-foreground">Faltan precios en los productos para calcularla</p>;
  const filas = [
    { clase: "A", n: abc.A, desc: "80 % del valor", color: "var(--chart-1)" },
    { clase: "B", n: abc.B, desc: "siguiente 15 %", color: "var(--chart-3)" },
    { clase: "C", n: abc.C, desc: "último 5 %", color: "var(--chart-2)" },
  ];
  return (
    <ul className="space-y-3">
      {filas.map((f) => (
        <li key={f.clase} className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent text-[13px] font-semibold">{f.clase}</span>
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-baseline justify-between text-[12.5px]">
              <span className="text-muted-foreground">{f.desc}</span>
              <span className="font-medium tabular-nums">{f.n.toLocaleString("es-PE")} productos</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-accent">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, (f.n / total) * 100)}%`, background: f.color }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ─────────── Estado de equipos con serie ───────────
export function EstadoEquipos({ equipos }: { equipos: Partial<Record<"DISPONIBLE" | "AVERIADO" | "EN_RETIRO" | "DESPACHADO", number>> }) {
  const estados = [
    { k: "DISPONIBLE", label: "Disponibles", color: "var(--ok)" },
    { k: "DESPACHADO", label: "Instalados / despachados", color: "var(--chart-2)" },
    { k: "EN_RETIRO", label: "Retirados por devolver", color: "var(--warn)" },
    { k: "AVERIADO", label: "Averiados", color: "var(--danger)" },
  ] as const;
  const total = estados.reduce((s, e) => s + (equipos[e.k] ?? 0), 0);
  if (!total) return <p className="py-8 text-center text-[12.5px] text-muted-foreground">Todavía no hay equipos con serie registrados</p>;
  return (
    <div>
      <p className="text-[22px] font-semibold leading-none tabular-nums">{total.toLocaleString("es-PE")}<span className="ml-1.5 text-[12px] font-normal text-muted-foreground">equipos</span></p>
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-accent">
        {estados.map((e) => (equipos[e.k] ?? 0) > 0 && (
          <div key={e.k} style={{ width: `${((equipos[e.k] ?? 0) / total) * 100}%`, background: e.color }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
        {estados.map((e) => (
          <li key={e.k} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ background: e.color }} />
              <span className="truncate">{e.label}</span>
            </span>
            <span className="font-medium tabular-nums">{(equipos[e.k] ?? 0).toLocaleString("es-PE")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
