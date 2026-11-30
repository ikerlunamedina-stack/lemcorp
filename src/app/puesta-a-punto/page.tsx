"use client";
// Puesta a punto: lo que le falta configurar a la empresa para usar Pirwa al 100 %, con enlace para corregir cada punto.
import Link from "next/link";
import { ArrowRight, CircleCheck, CircleDot, Info } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { PageBody } from "@/components/lem/corp";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

interface Punto { id: string; titulo: string; porQue: string; href: string; accion: string; n: number; nivel: "falta" | "info"; ejemplos: string[] }

export default function PuestaAPuntoPage() {
  const { datos, error, cargando } = useDatos<{ ok: boolean; error?: string; puntos: Punto[] }>("/api/v1/puesta-a-punto");
  const puntos = datos?.puntos ?? [];
  const faltan = puntos.filter((p) => p.n > 0 && p.nivel === "falta");
  const info = puntos.filter((p) => p.n > 0 && p.nivel === "info");
  const listos = puntos.filter((p) => p.n === 0);

  const fila = (p: Punto) => (
    <li key={p.id} className="flex flex-wrap items-start gap-3 px-4 py-3.5">
      <span className="mt-0.5 shrink-0">
        {p.n === 0 ? <CircleCheck className="h-4 w-4 text-ok" /> : p.nivel === "falta" ? <CircleDot className="h-4 w-4 text-warn" /> : <Info className="h-4 w-4 text-muted-foreground" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13.5px] font-medium", p.n === 0 && "text-muted-foreground")}>
          {p.titulo}
          {p.n > 0 && p.id !== "operador" && p.id !== "herramientas" && <span className="ml-1.5 tabular-nums text-muted-foreground">· {p.n.toLocaleString("es-PE")}</span>}
        </p>
        {p.n > 0 && (
          <>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">{p.porQue}</p>
            {p.ejemplos.length > 0 && <p className="mt-1 text-[12px] text-muted-foreground">Por ejemplo: {p.ejemplos.join(", ")}{p.n > p.ejemplos.length ? "…" : ""}</p>}
          </>
        )}
      </div>
      {p.n > 0 && (
        <Link href={p.href} className="inline-flex shrink-0 items-center gap-1 self-center text-[12.5px] font-medium text-primary hover:underline">
          {p.accion} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </li>
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Administración</p>
          <h1 className="text-[18px] font-bold tracking-tight">Puesta a punto</h1>
          <p className="text-[12px] text-muted-foreground">Lo que falta configurar para usar Pirwa al 100 %. Cada punto lleva a la pantalla donde se corrige.</p>
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo revisar: {error}</p>}
        {cargando ? (
          <EsqueletoLista filas={5} alto="h-14" />
        ) : (
          <div className="space-y-4">
            <section className="overflow-hidden rounded-lg border border-border bg-card">
              <header className="border-b border-border px-4 py-2.5 text-[12px] font-semibold text-muted-foreground">
                {faltan.length ? `Conviene corregir · ${faltan.length}` : "Lo importante está listo"}
              </header>
              {faltan.length ? <ul className="divide-y divide-border">{faltan.map(fila)}</ul> : <p className="px-4 py-4 text-[12.5px] text-muted-foreground">No falta nada importante por configurar.</p>}
            </section>
            {info.length > 0 && (
              <section className="overflow-hidden rounded-lg border border-border bg-card">
                <header className="border-b border-border px-4 py-2.5 text-[12px] font-semibold text-muted-foreground">Para mejorar · {info.length}</header>
                <ul className="divide-y divide-border">{info.map(fila)}</ul>
              </section>
            )}
            {listos.length > 0 && (
              <section className="overflow-hidden rounded-lg border border-border bg-card">
                <header className="border-b border-border px-4 py-2.5 text-[12px] font-semibold text-muted-foreground">Listo · {listos.length}</header>
                <ul className="divide-y divide-border">{listos.map(fila)}</ul>
              </section>
            )}
          </div>
        )}
      </PageBody>
    </AppShell>
  );
}
