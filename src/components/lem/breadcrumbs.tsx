"use client";
// Migas de pan automáticas a partir de la ruta y del menú (Inicio › Sección › Página).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { ETIQUETAS_EXTRA, ubicar } from "@/lib/navegacion";

export function Breadcrumbs() {
  const pathname = usePathname();
  if (!pathname || pathname === "/") return null;
  const { seccion, item } = ubicar(pathname);
  const etiqueta = item?.label ?? ETIQUETAS_EXTRA[pathname];
  const migas: { label: string; href?: string }[] = [];
  if (seccion && !seccion.item) migas.push({ label: seccion.label });
  if (etiqueta) migas.push({ label: etiqueta, href: item && item.href !== pathname ? item.href : undefined });

  return (
    <nav aria-label="Ruta" className="hidden items-center gap-1 px-4 pt-3 text-[12px] text-muted-foreground sm:flex sm:px-6 lg:px-8">
      <Link href="/" className="flex items-center rounded p-0.5 hover:text-foreground" aria-label="Inicio">
        <Home className="h-3.5 w-3.5" />
      </Link>
      {migas.map((m, i) => (
        <span key={i} className="flex items-center gap-1">
          <ChevronRight className="h-3.5 w-3.5 opacity-60" />
          {m.href ? (
            <Link href={m.href} className="hover:text-foreground">{m.label}</Link>
          ) : (
            <span className={i === migas.length - 1 ? "font-medium text-foreground" : undefined}>{m.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
