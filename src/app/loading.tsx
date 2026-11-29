"use client";
// Mientras llega una pantalla nueva: esqueleto debajo del menú (que ya no desaparece).
// Antes era un logo girando a pantalla completa que tapaba todo en cada cambio.
import { usePathname } from "next/navigation";
import { EsqueletoPagina } from "@/components/lem/esqueleto";
import { sinMarco } from "@/components/lem/app-shell";
import { PirwaCargando } from "@/components/lem/pirwa-logo";

export default function Loading() {
  const ruta = usePathname() ?? "/";
  // Portada, login y páginas legales: la marca con la caja rebotando (solo se ve si la espera pasa de ~0,3 s)
  if (sinMarco(ruta)) return <div className="flex min-h-screen items-center justify-center bg-background"><PirwaCargando /></div>;
  return <EsqueletoPagina />;
}
