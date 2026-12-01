"use client";
// Piezas de la parte de arriba del Inicio: reloj con fecha, aviso destacado que rota, dona y velocidad operativa.
// Colores sobrios del sistema (--chart-*, --ok/--warn/--danger), nada chillón.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

// ─────────── Reloj y fecha (solo en el navegador, para no desajustar con el servidor) ───────────
export function RelojFecha() {
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    const poner = () => setAhora(new Date());
    poner();
    const t = setInterval(poner, 30000);
    return () => clearInterval(t);
  }, []);
  if (!ahora) return <span className="inline-block h-4" />;
  const hora = ahora.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
  const fecha = ahora.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });
  return <span className="text-[12px] font-medium uppercase tracking-[0.18em] text-muted-foreground tabular-nums">{hora} · {fecha}</span>;
}

// ─────────── Aviso destacado (tarjeta grande que rota cada 6 s) ───────────
export interface AvisoGrande { id: string; titulo: string; texto: React.ReactNode; href?: string; tono?: "neutral" | "warn" | "danger" | "ok" }
const TONO_TITULO = { neutral: "text-primary", warn: "text-warn", danger: "text-danger", ok: "text-ok" } as const;

export function AvisoDestacado({ avisos }: { avisos: AvisoGrande[] }) {
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const n = avisos.length;
  useEffect(() => {
    if (n <= 1 || pausa) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [n, pausa]);
  const a = n ? avisos[i % n] : null;
  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card p-3" onMouseEnter={() => setPausa(true)} onMouseLeave={() => setPausa(false)}>
      <div className="flex min-h-[96px] flex-1 flex-col justify-center rounded-lg border border-border/70 bg-accent/40 px-4 py-4 lg:min-h-[150px] lg:px-5 lg:py-6" role="status" aria-live="polite">
        {a && (
          <div key={a.id} className="anim-aparecer">
            <p className={cn("text-[11.5px] font-semibold uppercase tracking-wider", TONO_TITULO[a.tono ?? "neutral"])}>{a.titulo}</p>
            {a.href
              ? <Link href={a.href} className="mt-1.5 block text-[16px] leading-snug hover:text-primary">{a.texto}</Link>
              : <p className="mt-1.5 text-[16px] leading-snug">{a.texto}</p>}
          </div>
        )}
      </div>
      <div className="mt-2.5 flex h-2 items-center justify-center gap-1.5">
        {n > 1 && avisos.map((x, k) => (
          <button
            key={x.id} type="button" aria-label={`Aviso ${k + 1} de ${n}`} onClick={() => setI(k)}
            className={cn("h-1.5 rounded-full transition-all", k === i % n ? "w-5 bg-foreground/70" : "w-1.5 bg-foreground/20 hover:bg-foreground/40")}
          />
        ))}
      </div>
    </div>
  );
}

// ─────────── Dona ───────────
export function Dona({ partes, centro, sub, size = 108 }: { partes: { valor: number; color: string }[]; centro: React.ReactNode; sub?: string; size?: number }) {
  const total = partes.reduce((s, p) => s + p.valor, 0) || 1;
  const r = 42;
  const c = 2 * Math.PI * r;
  const arcos: { largo: number; inicio: number; color: string }[] = [];
  let ac = 0;
  for (const p of partes) {
    if (p.valor <= 0) continue;
    const largo = (p.valor / total) * c;
    arcos.push({ largo, inicio: ac, color: p.color });
    ac += largo;
  }
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--accent)" strokeWidth="11" />
        {arcos.map((a, k) => (
          <circle key={k} cx="50" cy="50" r={r} fill="none" stroke={a.color} strokeWidth="11" strokeDasharray={`${a.largo} ${c - a.largo}`} strokeDashoffset={-a.inicio} />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[18px] font-semibold leading-none tabular-nums">{centro}</span>
        {sub && <span className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">{sub}</span>}
      </div>
    </div>
  );
}

// ─────────── Velocidad operativa: lo despachado a cuadrillas por día ───────────
const RANGOS = [{ k: "7D", dias: 7 }, { k: "30D", dias: 30 }, { k: "3M", dias: 91 }, { k: "1A", dias: 365 }] as const;
type Rango = (typeof RANGOS)[number]["k"];

function claveDia(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function VelocidadOperativa({ serie, etiqueta = "Despachado a cuadrillas", nombre = "Unidades", total }: {
  serie: { dia: string; unidades: number; valor: number }[];
  /** Texto arriba del gráfico y nombre de la serie en la ayuda (el Inicio del técnico muestra sus SOT liquidadas) */
  etiqueta?: string; nombre?: string;
  /** Texto del total abajo a la derecha (por defecto "N und · S/ X") */
  total?: (unidades: number, valor: number) => string;
}) {
  const [rango, setRango] = useState<Rango>("30D");
  const dias = RANGOS.find((r) => r.k === rango)?.dias ?? 30;
  const porDia = new Map(serie.map((s) => [s.dia, s]));
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  // En 1A se agrupa por semana para no dibujar 365 puntos
  const paso = dias > 91 ? 7 : 1;
  const datos: { etiqueta: string; unidades: number; valor: number }[] = [];
  for (let k = dias - 1; k >= 0; k -= paso) {
    let unidades = 0;
    let valor = 0;
    for (let j = 0; j < paso && k - j >= 0; j++) {
      const d = new Date(hoy);
      d.setDate(hoy.getDate() - k + j);
      const s = porDia.get(claveDia(d));
      if (s) { unidades += s.unidades; valor += s.valor; }
    }
    const d0 = new Date(hoy);
    d0.setDate(hoy.getDate() - k);
    datos.push({ etiqueta: d0.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit" }), unidades, valor });
  }
  const totU = datos.reduce((s, d) => s + d.unidades, 0);
  const totV = datos.reduce((s, d) => s + d.valor, 0);
  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11.5px] text-muted-foreground">{etiqueta}</span>
        <div className="flex gap-1">
          {RANGOS.map((r) => (
            <button
              key={r.k} type="button" onClick={() => setRango(r.k)}
              className={cn(
                "h-6 rounded-md px-2 text-[11px] font-medium transition-colors",
                rango === r.k ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >{r.k}</button>
          ))}
        </div>
      </div>
      <div className="h-[170px] min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={datos} margin={{ top: 6, right: 4, left: -22, bottom: 0 }}>
            <defs>
              <linearGradient id="velGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} minTickGap={24} tick={{ fill: "var(--muted-foreground)", fontSize: 10.5 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 10.5 }} />
            <Tooltip
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--foreground)" }}
              labelStyle={{ color: "var(--muted-foreground)" }}
              formatter={(v) => [Number(v).toLocaleString("es-PE"), nombre]}
            />
            <Area type="monotone" dataKey="unidades" stroke="var(--chart-1)" strokeWidth={2} fill="url(#velGrad)" animationDuration={500} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-[12px]">
        <span className="text-muted-foreground">{rango === "1A" ? "Último año" : `Últimos ${dias} días`}</span>
        <span className="font-semibold tabular-nums">{total ? total(totU, totV) : `${totU.toLocaleString("es-PE")} und · S/ ${Math.round(totV).toLocaleString("es-PE")}`}</span>
      </div>
    </div>
  );
}
