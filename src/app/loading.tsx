"use client";
// Mientras llega una pantalla nueva, debajo del menú (que ya no desaparece; antes un logo a pantalla completa
// tapaba todo en cada cambio): en la computadora, el esqueleto de la página; en el celular, la marca Pirwa con la
// caja saltando en el centro del contenido (solo se ve si la espera pasa de ~0,3 s).
import { usePathname } from "next/navigation";
import { EsqueletoPagina } from "@/components/lem/esqueleto";
import { sinMarco } from "@/components/lem/app-shell";
import { PirwaCargando } from "@/components/lem/pirwa-logo";

export default function Loading() {
  const ruta = usePathname() ?? "/";
  // Portada, login y páginas legales: la marca con la caja rebotando (solo se ve si la espera pasa de ~0,3 s)
  if (sinMarco(ruta)) return <div className="flex min-h-dvh items-center justify-center bg-background"><PirwaCargando /></div>;
  return (
    <>
      <div className="flex min-h-[62dvh] items-center justify-center lg:hidden"><PirwaCargando size={36} /></div>
      <div className="hidden lg:block">
        <div className="flex justify-center pt-6"><PirwaCargando size={30} /></div>
        <EsqueletoPagina />
      </div>
    </>
  );
}
