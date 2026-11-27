// Marca compacta de LEMCORP para la barra superior: isotipo (carretera) + nombre.
// El logo completo (LemcorpLogo) se reserva para login y pantalla de carga.
import { cn } from "@/lib/utils";

export function LemcorpMark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#003882] ring-1 ring-white/10">
        <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden="true">
          {/* Carretera curva estilizada */}
          <path d="M6 25 C 9 14, 17 7, 27 7" fill="none" stroke="#B8C2CC" strokeWidth="6.5" strokeLinecap="round" />
          <path d="M6 25 C 9 14, 17 7, 27 7" fill="none" stroke="#1f56d6" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M8.5 21 C 11 14.5, 16 10, 23 8.6" fill="none" stroke="#ffffff" strokeWidth="1.1" strokeDasharray="2.2 2" strokeLinecap="round" />
          <circle cx="25.5" cy="22.5" r="2.6" fill="#E3262E" />
        </svg>
      </span>
      {!compact && (
        <span className="flex items-baseline gap-1 leading-none">
          <span className="text-[14px] font-bold tracking-tight text-foreground">LEMCORP</span>
          <span className="text-[11px] font-semibold tracking-wide text-muted-foreground">WMS</span>
        </span>
      )}
    </span>
  );
}
