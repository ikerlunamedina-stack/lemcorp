"use client";
// Base de las pantallas de acceso (login, configuración inicial, cambio de contraseña), con los colores de
// la portada: a la izquierda la marca y lo que hace el sistema (oculto en el celular), a la derecha el formulario.
import { useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Barcode, ClipboardCheck, Eye, EyeOff, Loader2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { PirwaMark } from "@/components/lem/pirwa-logo";

const PUNTOS = [
  { icono: ArrowLeftRight, titulo: "Stock reservado y en tránsito", texto: "Físico, reservado y disponible de cada almacén, al momento" },
  { icono: Users, titulo: "Cuadrillas por zona", texto: "Cada técnico con su propio almacén dentro de su zona" },
  { icono: Barcode, titulo: "Series de cada equipo", texto: "Qué ONT o decodificador tiene cada técnico, por número de serie" },
  { icono: ClipboardCheck, titulo: "Liquidaciones por SOT", texto: "El técnico llena desde el celular y logística valida contra el acta" },
];

/** Panel de marca: fondo cálido con brillo suave, retícula tenue y los puntos fuertes del sistema. */
function PanelMarca() {
  return (
    <aside className="relative hidden overflow-hidden border-r border-white/[0.05] lg:flex lg:w-[55%] lg:flex-col">
      {/* Brillos cálidos (mismos tonos que los lienzos de la portada) */}
      <div aria-hidden="true" className="absolute inset-0" style={{
        background:
          "radial-gradient(60% 55% at 18% 22%, rgba(207,198,178,.16) 0%, transparent 60%)," +
          "radial-gradient(55% 50% at 85% 80%, rgba(183,180,157,.10) 0%, transparent 60%)," +
          "radial-gradient(40% 35% at 70% 15%, rgba(240,100,58,.07) 0%, transparent 70%)," +
          "linear-gradient(180deg, #17150e 0%, #121009 100%)",
      }} />
      {/* Retícula */}
      <div aria-hidden="true" className="absolute inset-0 opacity-[0.35]" style={{
        backgroundImage: "linear-gradient(rgba(237,236,236,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(237,236,236,.045) 1px, transparent 1px)",
        backgroundSize: "56px 56px",
        maskImage: "radial-gradient(80% 70% at 35% 45%, #000 30%, transparent 85%)",
        WebkitMaskImage: "radial-gradient(80% 70% at 35% 45%, #000 30%, transparent 85%)",
      }} />
      {/* Puntos de luz */}
      <div aria-hidden="true" className="absolute inset-0">
        {[[12, 18], [34, 9], [58, 26], [81, 12], [22, 71], [47, 83], [73, 64], [90, 44], [8, 46], [64, 92]].map(([x, y], i) => (
          <span key={i} className="absolute h-[2px] w-[2px] rounded-full bg-[#edecec]" style={{ left: `${x}%`, top: `${y}%`, opacity: 0.12 + (i % 3) * 0.08 }} />
        ))}
      </div>

      <div className="relative flex flex-1 flex-col justify-center px-14 xl:px-20">
        <Link href="/inicio" aria-label="Pirwa, inicio" className="mb-6 flex w-fit items-center">
          <PirwaMark size={60} className="[--foreground:#edecec]" />
        </Link>
        <p className="max-w-[440px] text-[17px] leading-relaxed text-[#a19d94]">
          Control de almacén para contratas de telecomunicaciones: del almacén de zona a la cuadrilla, y de la cuadrilla al cliente.
        </p>

        <ul className="mt-12 space-y-5">
          {PUNTOS.map(({ icono: Icono, titulo, texto }) => (
            <li key={titulo} className="flex items-start gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.04] text-[#d6d3cb]">
                <Icono className="h-[18px] w-[18px]" />
              </span>
              <span>
                <span className="block text-[14px] font-semibold text-[#edecec]">{titulo}</span>
                <span className="block text-[13px] text-[#7a776f]">{texto}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative flex items-center gap-4 px-14 pb-8 xl:px-20">
        <span className="h-px flex-1 bg-white/[0.06]" />
        <span className="text-[11px] font-medium uppercase tracking-[0.25em] text-[#5f5c55]">Warehouse management</span>
        <span className="h-px flex-1 bg-white/[0.06]" />
      </div>
    </aside>
  );
}

export function AuthShell({ children, pie }: { children: React.ReactNode; pie?: React.ReactNode }) {
  return (
    // "dark" + "tema-local" para que los componentes internos usen la paleta oscura aunque la app esté en claro
    <div className="dark tema-local flex min-h-dvh bg-[#14120b] text-[#edecec] antialiased selection:bg-[#3b5bdb]/40">
      <PanelMarca />
      <div className="flex min-h-dvh flex-1 flex-col bg-[#1a1812]">
        {/* En el celular, la marca va arriba */}
        {/* En el celular instalado como app, respeta la barra de estado (muesca) arriba y la barra de gestos abajo */}
        <header className="flex items-center px-6 py-5 lg:hidden" style={{ paddingTop: "max(env(safe-area-inset-top, 0px), 1.25rem)" }}>
          <Link href="/inicio" aria-label="Pirwa, inicio" className="flex items-center gap-2.5">
            <PirwaMark size={24} className="[--foreground:#edecec]" />
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center px-6 py-10">
          <div className="w-full max-w-[384px]">{children}</div>
        </main>
        <footer className="px-6 py-5 text-center text-[11.5px] text-[#5f5c55]" style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 1.25rem)" }}>
          {pie ?? <>Pirwa · Acceso solo para personal autorizado</>}
        </footer>
      </div>
    </div>
  );
}

/** Título y subtítulo del formulario. */
export function TituloAuth({ titulo, sub }: { titulo: string; sub?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-[24px] font-bold leading-tight tracking-[-0.02em] text-[#edecec]">{titulo}</h1>
      {sub && <p className="mt-1.5 text-[14px] text-[#8b877e]">{sub}</p>}
    </div>
  );
}

const claseInput =
  "h-11 w-full rounded-lg border border-[#2e2b23] bg-[#221f18] px-3.5 text-[14px] text-[#edecec] placeholder:text-[#5f5c55] " +
  "outline-none transition-colors hover:border-[#3a3730] focus:border-[#6b6860] focus:bg-[#25221b] disabled:opacity-50";

type ConIcono = { icono?: React.ComponentType<{ className?: string }> };

export function CampoAuth({
  label, error, ayuda, icono: Icono, className, ...props
}: React.ComponentProps<"input"> & ConIcono & { label: string; error?: string | null; ayuda?: React.ReactNode }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-2 block text-[13px] font-semibold text-[#d6d3cb]">{label}</span>
      <span className="relative block">
        {Icono && <Icono className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6860]" />}
        <input {...props} className={cn(claseInput, Icono && "pl-10")} aria-invalid={!!error || undefined} />
      </span>
      {error ? <span className="mt-1.5 block text-[12px] text-[#e2725b]">{error}</span>
        : ayuda ? <span className="mt-1.5 block text-[12px] text-[#6b6860]">{ayuda}</span> : null}
    </label>
  );
}

export function CampoPasswordAuth({
  label, error, ayuda, icono: Icono, ...props
}: React.ComponentProps<"input"> & ConIcono & { label: string; error?: string | null; ayuda?: React.ReactNode }) {
  const [ver, setVer] = useState(false);
  return (
    <label className="block">
      <span className="mb-2 block text-[13px] font-semibold text-[#d6d3cb]">{label}</span>
      <span className="relative block">
        {Icono && <Icono className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6860]" />}
        <input {...props} type={ver ? "text" : "password"} className={cn(claseInput, "pr-11", Icono && "pl-10")} aria-invalid={!!error || undefined} />
        <button
          type="button"
          onClick={() => setVer((v) => !v)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-[#6b6860] transition-colors hover:text-[#edecec]"
          aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
          tabIndex={-1}
        >
          {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </span>
      {error ? <span className="mt-1.5 block text-[12px] text-[#e2725b]" role="alert">{error}</span>
        : ayuda ? <span className="mt-1.5 block text-[12px] text-[#6b6860]">{ayuda}</span> : null}
    </label>
  );
}

/** Botón principal: crema sobre oscuro, como "Entrar" en la portada. */
export function BotonAuth({ cargando, children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { cargando?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || cargando}
      className={cn(
        "flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#edecec] text-[14px] font-semibold text-[#14120b]",
        "shadow-[0_8px_24px_-10px_rgba(237,236,236,.35)] transition-colors hover:bg-white active:bg-[#dcdad5] disabled:pointer-events-none disabled:opacity-40",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#edecec]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1a1812]",
        className,
      )}
    >
      {cargando && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

/** Contenedor que entra con un fundido corto al cambiar de paso. */
export function PasoAuth({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("auth-entrada", className)}>{children}</div>;
}
