// Página pública de LEMCORP (la que ve quien aún no ha iniciado sesión).
// Estilo sobrio: fondo oscuro cálido, tipografía limpia, maquetas reales del producto y nada de adornos.
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDownToLine, ArrowLeftRight, ArrowRight, Barcode, ClipboardCheck, FileSpreadsheet, ShieldCheck, Smartphone, Undo2, Users, Warehouse,
} from "lucide-react";
import { LemcorpMark } from "@/components/lem/lemcorp-mark";
import { LienzoPintado, Ventana } from "@/components/lem/landing/maquetas";
import { Escalar, ReplicaCelular, ReplicaCentros, ReplicaTransferencia } from "@/components/lem/landing/replica";
import { Tutoriales } from "@/components/lem/landing/tutoriales";

export const metadata: Metadata = {
  title: "LEMCORP — Control de almacén para contratas",
  description: "Recepciones, transferencias a cuadrillas, stock reservado y liquidaciones por SOT en un solo sistema.",
};

const ENLACES = [
  { href: "#producto", label: "Producto" },
  { href: "#cuadrillas", label: "Cuadrillas" },
  { href: "#liquidaciones", label: "Liquidaciones" },
  { href: "#por-que", label: "Por qué LEMCORP" },
];

const CAPACIDADES = [
  { icono: ArrowDownToLine, texto: "Recepciones" },
  { icono: ArrowLeftRight, texto: "Transferencias" },
  { icono: ShieldCheck, texto: "Aprobaciones" },
  { icono: Barcode, texto: "Series" },
  { icono: Users, texto: "Cuadrillas" },
  { icono: ClipboardCheck, texto: "Liquidaciones" },
  { icono: Undo2, texto: "Retiros" },
  { icono: FileSpreadsheet, texto: "Carga masiva" },
];

const ANTES_DESPUES = [
  { antes: "“¿Qué equipos lleva el técnico?” Nadie lo sabía con certeza.", con: "Cada cuadrilla tiene su almacén: se ve su stock y sus series en tiempo real." },
  { antes: "El material se entregaba sin que nadie lo revisara.", con: "Borrador, revisión, aprobación y validación: nada se mueve sin pasar por logística." },
  { antes: "Dos personas despachaban lo mismo a la vez.", con: "Lo enviado a revisión queda reservado. Nadie puede comprometerlo dos veces." },
  { antes: "Las SOT se escribían a mano y con errores.", con: "Logística las carga desde Excel; el técnico solo rellena lo que hizo." },
  { antes: "El técnico declaraba de más y no había cómo comprobarlo.", con: "Logística revisa contra el acta y corrige antes de validar." },
  { antes: "Los equipos retirados se perdían en el camino.", con: "Lo retirado entra al almacén del técnico con su serie, listo para devolver." },
];

function Seccion({ id, children, className = "" }: { id?: string; children: React.ReactNode; className?: string }) {
  return <section id={id} className={`mx-auto w-full max-w-[1100px] scroll-mt-20 px-5 sm:px-8 ${className}`}>{children}</section>;
}

/** Título en dos tonos: lo importante en claro y la explicación en gris, como una sola frase. */
function Bloque({ titulo, texto, enlace }: { titulo: string; texto: string; enlace?: { href: string; label: string } }) {
  return (
    <div className="max-w-[440px]">
      <h3 className="text-[19px] font-medium leading-[1.35] tracking-[-0.01em] text-[#edecec] sm:text-[21px]">{titulo}</h3>
      <p className="text-[19px] font-medium leading-[1.35] tracking-[-0.01em] text-[#7a776f] sm:text-[21px]">{texto}</p>
      {enlace && (
        <Link href={enlace.href} className="mt-4 inline-flex items-center gap-1 text-[14px] text-[#f0643a] transition-colors hover:text-[#ff7a52]">
          {enlace.label} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

export default function InicioPage() {
  return (
    <div className="dark tema-local min-h-dvh bg-[#14120b] text-[#edecec] antialiased selection:bg-[#3b5bdb]/40">
      {/* ── Barra superior ── */}
      <header className="sticky top-0 z-30 border-b border-white/[0.04] bg-[#14120b]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-[1100px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/inicio" aria-label="LEMCORP, inicio"><LemcorpMark /></Link>
          <nav className="hidden items-center gap-7 text-[13.5px] text-[#c9c6be] md:flex">
            {ENLACES.map((e) => <a key={e.href} href={e.href} className="transition-colors hover:text-[#edecec]">{e.label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className="hidden px-2 text-[13.5px] text-[#c9c6be] transition-colors hover:text-[#edecec] sm:block">Iniciar sesión</Link>
            <Link href="/login" className="rounded-full bg-[#edecec] px-3.5 py-1.5 text-[13px] font-medium text-[#14120b] transition-colors hover:bg-white">Entrar</Link>
          </div>
        </div>
      </header>

      <main>
        {/* ── Portada ── */}
        <Seccion className="pb-10 pt-16 sm:pt-24">
          <h1 className="max-w-[640px] text-[28px] font-medium leading-[1.2] tracking-[-0.02em] sm:text-[34px]">
            LEMCORP es el control de almacén para contratas que instalan en campo.
          </h1>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link href="/login" className="inline-flex items-center gap-1.5 rounded-full bg-[#edecec] px-5 py-2.5 text-[14px] font-medium text-[#14120b] transition-colors hover:bg-white">
              Iniciar sesión
            </Link>
            <a href="#tutoriales" className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-5 py-2.5 text-[14px] text-[#edecec] transition-colors hover:bg-white/[0.1]">
              Ver cómo funciona <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </Seccion>

        {/* ── Producto en uso: tutoriales animados ── */}
        <Seccion id="tutoriales" className="scroll-mt-24">
          <Tutoriales />
        </Seccion>

        {/* ── Lo que controla ── */}
        <Seccion className="pt-20">
          <p className="mb-6 text-center text-[13.5px] text-[#a19d94]">Todo el recorrido del material, en un solo sistema</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {CAPACIDADES.map(({ icono: Icono, texto }) => (
              <div key={texto} className="flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-md bg-white/[0.035] text-[#c9c6be] transition-colors hover:bg-white/[0.06]">
                <Icono className="h-[18px] w-[18px]" strokeWidth={1.6} />
                <span className="text-[12.5px]">{texto}</span>
              </div>
            ))}
          </div>
        </Seccion>

        {/* ── Cuadrillas ── */}
        <Seccion id="producto" className="pt-28">
          <div id="cuadrillas" className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
            <LienzoPintado className="p-5 sm:p-8">
              <Ventana titulo="Centros de distribución"><Escalar ancho={1200} alto={720}><ReplicaCentros /></Escalar></Ventana>
            </LienzoPintado>
            <Bloque
              titulo="Sabes qué lleva cada técnico."
              texto="Cada cuadrilla tiene su propio almacén dentro de su zona. Lo que sale del Almacén Norte entra al de Yola Ponce, con sus series, y queda a la vista."
              enlace={{ href: "/login", label: "Ver el stock por cuadrilla" }}
            />
          </div>
        </Seccion>

        {/* ── Aprobaciones ── */}
        <Seccion className="pt-28">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.25fr]">
            <div className="order-2 lg:order-1">
              <Bloque
                titulo="Nada se mueve sin aprobación."
                texto="Borrador, revisión, aprobado y validado. Desde que se envía a revisión el material queda reservado, y solo baja del almacén cuando se valida."
                enlace={{ href: "/login", label: "Conocer el flujo de transferencias" }}
              />
            </div>
            <LienzoPintado className="order-1 p-5 sm:p-8 lg:order-2">
              <Ventana titulo="Transferencia"><Escalar ancho={1200} alto={600}><ReplicaTransferencia /></Escalar></Ventana>
            </LienzoPintado>
          </div>
        </Seccion>

        {/* ── Liquidaciones ── */}
        <Seccion id="liquidaciones" className="pt-28">
          <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
            <LienzoPintado className="flex justify-center p-6 sm:p-10">
              <ReplicaCelular />
            </LienzoPintado>
            <Bloque
              titulo="Liquidaciones desde el celular."
              texto="Logística carga las SOT desde Excel. El técnico rellena en campo lo que instaló y lo que retiró, y logística lo valida contra el acta."
              enlace={{ href: "/login", label: "Ver las liquidaciones" }}
            />
          </div>
        </Seccion>

        {/* ── Antes y con LEMCORP ── */}
        <Seccion id="por-que" className="pt-32">
          <h2 className="mb-10 text-center text-[24px] font-medium tracking-[-0.02em] sm:text-[28px]">El fin de los equipos perdidos en campo.</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ANTES_DESPUES.map((c) => (
              <article key={c.antes} className="flex flex-col justify-between rounded-lg bg-white/[0.035] p-5">
                <p className="text-[14.5px] leading-relaxed text-[#edecec]">{c.antes}</p>
                <p className="mt-6 border-t border-white/[0.06] pt-4 text-[13px] leading-relaxed text-[#a19d94]">
                  <span className="text-[#edecec]">Con LEMCORP: </span>{c.con}
                </p>
              </article>
            ))}
          </div>
        </Seccion>

        {/* ── Pensado para crecer ── */}
        <Seccion className="pt-32">
          <h2 className="mb-6 text-[20px] font-medium tracking-[-0.01em]">Pensado para el trabajo real</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {[
              { icono: Smartphone, titulo: "Hecho para el campo", texto: "El técnico trabaja desde su celular: sus SOT, su stock y sus series, sin papeles.", enlace: "Abrir la vista del técnico", href: "/login" },
              { icono: Warehouse, titulo: "Por proyecto y por zona", texto: "Proyecto, almacenes de zona y cuadrillas. Cada uno ve y entrega solo lo suyo.", enlace: "Ver los almacenes", href: "/login" },
              { icono: Barcode, titulo: "Trazabilidad por serie", texto: "Cada equipo se sigue por su serie: dónde está, quién lo tiene y dónde se instaló.", enlace: "Ver el inventario", href: "/login" },
            ].map(({ icono: Icono, titulo, texto, enlace, href }) => (
              <article key={titulo} className="flex flex-col rounded-lg bg-white/[0.035] p-5">
                <Icono className="mb-4 h-5 w-5 text-[#a19d94]" strokeWidth={1.6} />
                <p className="text-[15px] text-[#edecec]">{titulo}</p>
                <p className="mt-1 flex-1 text-[13.5px] leading-relaxed text-[#8f8b82]">{texto}</p>
                <Link href={href} className="mt-5 inline-flex items-center gap-1 text-[13.5px] text-[#f0643a] transition-colors hover:text-[#ff7a52]">
                  {enlace} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </article>
            ))}
          </div>
        </Seccion>

        {/* ── Llamada final ── */}
        <Seccion className="py-32 text-center">
          <h2 className="text-[26px] font-medium tracking-[-0.02em] sm:text-[32px]">Ordena tu almacén hoy.</h2>
          <p className="mx-auto mt-2 max-w-[420px] text-[15px] text-[#8f8b82]">Tu administrador te da acceso y empiezas a trabajar.</p>
          <Link href="/login" className="mt-7 inline-flex items-center gap-1.5 rounded-full bg-[#edecec] px-5 py-2.5 text-[14px] font-medium text-[#14120b] transition-colors hover:bg-white">
            Iniciar sesión
          </Link>
        </Seccion>
      </main>

      {/* ── Pie ── */}
      <footer className="border-t border-white/[0.05]">
        <div className="mx-auto grid w-full max-w-[1100px] grid-cols-2 gap-8 px-5 py-14 text-[13px] sm:grid-cols-4 sm:px-8">
          {[
            { titulo: "Producto", items: [["Stock por cuadrilla", "#cuadrillas"], ["Transferencias", "#producto"], ["Liquidaciones", "#liquidaciones"], ["Por qué LEMCORP", "#por-que"]] },
            { titulo: "Acceso", items: [["Iniciar sesión", "/login"], ["Vista del técnico", "/login"]] },
            { titulo: "Para quién", items: [["Contratas de telecomunicaciones", "#por-que"], ["Logística y almacén", "#producto"], ["Técnicos en campo", "#liquidaciones"]] },
            { titulo: "LEMCORP", items: [["Inicio", "/inicio"], ["Términos y condiciones", "/terminos"], ["Política de privacidad", "/privacidad"]] },
          ].map((col) => (
            <div key={col.titulo}>
              <p className="mb-3 text-[#6b6860]">{col.titulo}</p>
              <ul className="space-y-2">
                {col.items.map(([t, h]) => <li key={t}><a href={h} className="text-[#c9c6be] transition-colors hover:text-[#edecec]">{t}</a></li>)}
              </ul>
            </div>
          ))}
        </div>
        <div className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center justify-between gap-3 px-5 pb-10 text-[12px] text-[#6b6860] sm:px-8">
          <span>© {new Date().getFullYear()} LEMCORP</span>
          <span>Control de almacén para contratas</span>
        </div>
      </footer>
    </div>
  );
}
