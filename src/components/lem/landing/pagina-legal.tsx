// Plantilla de las páginas legales públicas (términos y privacidad), con el estilo de la portada.
import type { ReactNode } from "react";
import Link from "next/link";
import { LemcorpMark } from "@/components/lem/lemcorp-mark";

export function PaginaLegal({ titulo, actualizado, children }: { titulo: string; actualizado: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#14120b] text-[#edecec]">
      <header className="border-b border-white/[0.05]">
        <div className="mx-auto flex h-14 w-full max-w-[760px] items-center justify-between px-5">
          <Link href="/inicio" aria-label="LEMCORP — Inicio"><LemcorpMark /></Link>
          <Link href="/login" className="text-[13px] text-[#c9c6be] hover:text-[#edecec]">Iniciar sesión</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[760px] px-5 py-12">
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{titulo}</h1>
        <p className="mt-1 text-[13px] text-[#8f8b82]">Última actualización: {actualizado}</p>
        <div className="mt-8 space-y-6 text-[14.5px] leading-7 text-[#c9c6be] [&_h2]:mb-2 [&_h2]:text-[16px] [&_h2]:font-medium [&_h2]:text-[#edecec] [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
          {children}
        </div>
      </main>
      <footer className="border-t border-white/[0.05]">
        <div className="mx-auto flex w-full max-w-[760px] flex-wrap gap-4 px-5 py-8 text-[12.5px] text-[#6b6860]">
          <span>© {new Date().getFullYear()} LEMCORP</span>
          <Link href="/terminos" className="hover:text-[#edecec]">Términos y condiciones</Link>
          <Link href="/privacidad" className="hover:text-[#edecec]">Política de privacidad</Link>
        </div>
      </footer>
    </div>
  );
}
