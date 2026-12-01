"use client";
// Pantalla de inicio al abrir Pirwa (PC y celular), como una app: mientras se abre y se revisa la sesión se ve la
// palabra "pirwa" con su caja saltando sobre el fondo, y se va con un fundido apenas está lista.
// Solo al abrir (no en cada cambio de pantalla, que usa loading.tsx). Viene ya en el HTML del servidor, así que se
// ve aunque el equipo tarde en cargar el resto.
import { useEffect, useState } from "react";
import { PirwaMark } from "@/components/lem/pirwa-logo";
import { cn } from "@/lib/utils";

export function SplashPirwa({ listo }: { listo: boolean }) {
  const [quitado, setQuitado] = useState(false);
  useEffect(() => {
    if (!listo) return;
    const t = setTimeout(() => setQuitado(true), 500); // después del fundido
    return () => clearTimeout(t);
  }, [listo]);
  if (quitado) return null;
  return (
    <div
      role={listo ? undefined : "status"}
      aria-label={listo ? undefined : "Abriendo Pirwa"}
      aria-hidden={listo || undefined}
      className={cn("splash-pirwa fixed inset-0 z-[300] flex flex-col items-center justify-center bg-background", listo && "splash-pirwa-fuera")}
    >
      <PirwaMark size={50} rebotando />
      <p className="splash-pirwa-lema mt-4 text-[12.5px] tracking-wide text-muted-foreground">tu almacén virtual</p>
    </div>
  );
}
