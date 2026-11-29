"use client";
// Mientras llega una pantalla nueva: esqueleto debajo del menú (que ya no desaparece).
// Antes era un logo girando a pantalla completa que tapaba todo en cada cambio.
import { usePathname } from "next/navigation";
import { EsqueletoPagina } from "@/components/lem/esqueleto";
import { sinMarco } from "@/components/lem/app-shell";

export default function Loading() {
  const ruta = usePathname() ?? "/";
  // Portada, login y páginas legales: fondo liso, sin esqueleto de sistema
  if (sinMarco(ruta)) return <div className="min-h-screen bg-background" />;
  return <EsqueletoPagina />;
}
