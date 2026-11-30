"use client";
// Campana de la barra superior: lo pendiente para cada persona (pedidos por despachar, material por confirmar,
// documentos por aprobar…). Se actualiza cada minuto y al volver a la ventana. Si aparece algo nuevo:
// aviso pequeño dentro de Pirwa, o aviso del sistema si estás en otra ventana (con permiso del navegador).
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { mostrarAvisoSistema } from "@/lib/avisos-sistema";
import { cn } from "@/lib/utils";

interface Aviso { id: string; titulo: string; detalle: string; href: string; n: number; tono: "warn" | "info" | "danger" | "neutral" }
const PUNTO: Record<Aviso["tono"], string> = { warn: "bg-warn", info: "bg-info", danger: "bg-danger", neutral: "bg-muted-foreground/50" };
const CADA_MS = 60_000;

export function CampanaAvisos() {
  const [avisos, setAvisos] = useState<Aviso[] | null>(null);
  const previos = useRef<Map<string, number> | null>(null);

  // Promesa encadenada: el estado solo cambia cuando llega la respuesta
  const cargar = useCallback(() =>
    fetch("/api/v1/avisos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { ok: boolean; avisos: Aviso[] } | null) => {
        if (!j?.ok) return;
        const lista = j.avisos;
        // ¿Hay algo nuevo desde la última vez? (la primera carga no avisa)
        if (previos.current) {
          const nuevos = lista.filter((a) => a.n > (previos.current!.get(a.id) ?? 0));
          if (nuevos.length) {
            const titulo = nuevos.length === 1 ? nuevos[0].titulo : `${nuevos.length} avisos nuevos`;
            const cuerpo = nuevos.map((a) => `${a.titulo}: ${a.detalle}`).join(" · ");
            if (document.visibilityState === "visible" && document.hasFocus()) toast({ title: titulo, description: cuerpo });
            else void mostrarAvisoSistema({ titulo: `Pirwa · ${titulo}`, cuerpo, tag: "pirwa-avisos", url: nuevos[0].href });
          }
        }
        previos.current = new Map(lista.map((a) => [a.id, a.n]));
        setAvisos(lista);
      })
      .catch(() => { /* sin conexión: se reintenta en el próximo ciclo */ }), []);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => void cargar(), CADA_MS);
    const alVolver = () => { if (document.visibilityState === "visible") void cargar(); };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", alVolver); window.removeEventListener("focus", alVolver); };
  }, [cargar]);

  const total = (avisos ?? []).reduce((s, a) => s + a.n, 0);

  return (
    <DropdownMenu onOpenChange={(v) => { if (v) void cargar(); }}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
          aria-label={total ? `Avisos: ${total} pendiente${total === 1 ? "" : "s"}` : "Avisos: nada pendiente"}
        >
          <Bell className="h-4 w-4" />
          {total > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-3 py-2.5">
          <p className="text-[13px] font-semibold">Pendientes</p>
          <p className="text-[11.5px] text-muted-foreground">Lo que te toca hacer ahora</p>
        </div>
        {avisos && avisos.length === 0 ? (
          <div className="flex items-center gap-2 px-3 py-5 text-[12.5px] text-muted-foreground">
            <CheckCheck className="h-4 w-4 text-ok" /> Todo al día
          </div>
        ) : (
          <div className="max-h-[360px] overflow-y-auto py-1">
            {(avisos ?? []).map((a) => (
              <DropdownMenuItem key={a.id} asChild className="cursor-pointer rounded-none px-3 py-2">
                <Link href={a.href} className="flex items-start gap-2.5">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", PUNTO[a.tono])} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug">{a.titulo}</span>
                    <span className="block text-[11.5px] text-muted-foreground">{a.detalle}</span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold tabular-nums">{a.n}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
