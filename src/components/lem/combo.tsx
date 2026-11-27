"use client";
// Selector con buscador (almacenes, socios, ubicaciones…): siempre se elige de una lista.
import { useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { normalizarNombre } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

export interface OpcionCombo {
  value: string;
  label: string;
  /** Texto secundario (código, RUC…) */
  sub?: string;
  disabled?: boolean;
}

export function Combo({
  value, onChange, opciones, placeholder = "Seleccionar…", disabled, className, vacio = "Sin resultados", mono, ariaLabel, permitirVacio,
}: {
  value: string;
  onChange: (v: string) => void;
  opciones: OpcionCombo[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  vacio?: string;
  mono?: boolean;
  ariaLabel?: string;
  /** Muestra una opción para dejar el campo vacío */
  permitirVacio?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const sel = opciones.find((o) => o.value === value);
  const nq = normalizarNombre(q);
  const visibles = opciones.filter((o) => !nq || normalizarNombre(`${o.label} ${o.sub ?? ""}`).includes(nq)).slice(0, 300);

  return (
    <Popover open={abierto} onOpenChange={(o) => { setAbierto(o); if (!o) setQ(""); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={abierto}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-2.5 text-left text-[13px] outline-none transition-colors",
            "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
            mono && "font-mono",
            className,
          )}
        >
          <span className={cn("truncate", !sel && "text-muted-foreground")}>{sel ? sel.label : placeholder}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[--radix-popover-trigger-width] min-w-[240px] p-0">
        <div className="flex items-center gap-2 border-b border-border px-2.5">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar…"
            className="h-9 w-full bg-transparent text-[13px] outline-none"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const primero = visibles.find((o) => !o.disabled);
                if (primero) { onChange(primero.value); setAbierto(false); setQ(""); }
              }
            }}
          />
        </div>
        <ul role="listbox" className="max-h-[280px] overflow-y-auto p-1 scroll-thin">
          {permitirVacio !== undefined && (
            <li>
              <button type="button" onClick={() => { onChange(""); setAbierto(false); setQ(""); }} className="flex w-full items-center rounded px-2 py-1.5 text-left text-[13px] text-muted-foreground hover:bg-accent">
                {permitirVacio}
              </button>
            </li>
          )}
          {visibles.length === 0 && <li className="px-2 py-3 text-center text-[12px] text-muted-foreground">{vacio}</li>}
          {visibles.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                disabled={o.disabled}
                onClick={() => { onChange(o.value); setAbierto(false); setQ(""); }}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-accent disabled:pointer-events-none disabled:opacity-40",
                  o.value === value && "bg-accent",
                )}
              >
                <Check className={cn("h-3.5 w-3.5 shrink-0", o.value === value ? "opacity-100 text-primary" : "opacity-0")} />
                <span className={cn("min-w-0 flex-1 truncate", mono && "font-mono")}>{o.label}</span>
                {o.sub && <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{o.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
