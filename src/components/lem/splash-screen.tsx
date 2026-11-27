"use client";
// Intro animada de LEMCORP: solo la PRIMERA vez por sesión del navegador
// (antes bloqueaba ~8 s en cada recarga). Se puede saltar con clic o tecla.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const CLAVE = "lemcorp-intro-vista";
/** Páginas públicas y de acceso: sobrias, sin intro animada. */
const SIN_INTRO = ["/inicio", "/login", "/cambiar-password"];
const DURACION_MS = 7200;

export function SplashScreen() {
  // Empieza oculta: el servidor y el primer render coinciden; se decide en el navegador.
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);
  const pathname = usePathname();
  const sinIntro = SIN_INTRO.some((r) => pathname === r || pathname?.startsWith(r + "/"));

  useEffect(() => {
    if (sinIntro) return;
    let vista = false;
    try { vista = sessionStorage.getItem(CLAVE) === "1"; sessionStorage.setItem(CLAVE, "1"); } catch { vista = true; }
    if (vista || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se decide tras leer sessionStorage
    setVisible(true);
  }, [sinIntro]);

  useEffect(() => {
    if (!visible) return;
    const cerrar = () => setFading(true);
    const fadeTimer = setTimeout(cerrar, DURACION_MS);
    window.addEventListener("keydown", cerrar, { once: true });
    document.documentElement.style.overflow = "hidden";
    return () => {
      clearTimeout(fadeTimer);
      window.removeEventListener("keydown", cerrar);
      document.documentElement.style.overflow = "";
    };
  }, [visible]);

  useEffect(() => {
    if (!fading) return;
    const t = setTimeout(() => setVisible(false), 500);
    return () => clearTimeout(t);
  }, [fading]);

  if (!visible) return null;

  return (
    <div
      role="presentation"
      onClick={() => setFading(true)}
      className="fixed inset-0 z-[9999] cursor-pointer overflow-hidden bg-background"
      style={{ opacity: fading ? 0 : 1, transition: "opacity 0.5s ease", pointerEvents: fading ? "none" : "auto" }}
    >
      <iframe
        src="/intro.html"
        className="pointer-events-none fixed inset-0 h-screen w-screen border-0"
        style={{ background: "transparent" }}
        title="Intro LEMCORP Logistics"
      />
      <span className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[11.5px] text-muted-foreground">Haz clic o pulsa una tecla para continuar</span>
    </div>
  );
}
