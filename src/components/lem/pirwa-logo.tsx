// Marca de Pirwa ("troje" en quechua: el depósito donde se guarda la cosecha).
// El logo es la propia palabra "pirwa": el punto de la i es una caja naranja que salta.
//  - PirwaMark: la palabra (menú, login, portada). Al pasar el mouse, la caja da un salto.
//  - PirwaIcono: solo la i con su caja, dentro de un cuadro (favicon, celular, espacios chicos).
//  - PirwaCargando: la palabra grande con la caja rebotando (pantallas de espera).
// Las animaciones están en globals.css (.pirwa-*) y se apagan si el usuario pide "reducir movimiento".
import { cn } from "@/lib/utils";

export const PIRWA_NARANJA = "#E0572A";

/** La palabra "pirwa" con la caja en la i. `size` = tamaño de letra en px. */
export function PirwaMark({ className, size = 21, rebotando = false, salto }: { className?: string; size?: number; rebotando?: boolean; salto?: number }) {
  return (
    <span role="img" aria-label="Pirwa" className={cn("pirwa-marca inline-flex select-none items-center", className)} style={{ fontSize: size }}>
      <span aria-hidden="true" className="pirwa-palabra">
        p<span className="relative inline-block">ı<span key={salto} className={cn("pirwa-caja", rebotando && "pirwa-caja-rebota", !!salto && "pirwa-caja-salta")} /></span>rwa
      </span>
    </span>
  );
}

/** Ícono cuadrado: la i de Pirwa con su caja. Dibujado (no depende de la tipografía). */
export function PirwaIcono({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-7 w-7 shrink-0", className)} role="img" aria-label="Pirwa">
      <rect width="32" height="32" rx="8" fill="#1a1812" />
      <rect x="12.75" y="13.5" width="6.5" height="12.5" rx="1.6" fill="#edecec" />
      <rect x="12" y="4.5" width="8" height="7.2" rx="1.8" fill={PIRWA_NARANJA} />
    </svg>
  );
}

/** Espera: la palabra con la caja rebotando. Aparece con un pequeño retraso para no "parpadear" si la carga es rápida. */
export function PirwaCargando({ className, size = 46 }: { className?: string; size?: number }) {
  return (
    <div role="status" aria-label="Cargando" className={cn("pirwa-espera flex flex-col items-center gap-3", className)}>
      <PirwaMark size={size} rebotando />
    </div>
  );
}
