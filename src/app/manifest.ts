// Pirwa como app en el celular ("Agregar a la pantalla de inicio"): nombre, ícono y colores.
// Al abrirla, Android muestra el ícono sobre el fondo oscuro y luego sigue la pantalla de inicio de Pirwa
// (splash-pirwa.tsx), sin cortes. Se abre en el login: si ya hay sesión, el login lleva directo a Inicio
// (o a "Mis SOT" si es técnico).
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Pirwa — tu almacén virtual",
    short_name: "Pirwa",
    description: "Control de almacén para contratas de telecomunicaciones: stock por zona y cuadrilla, series de equipos y liquidaciones por SOT.",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#272520",
    theme_color: "#211f1b",
    lang: "es-PE",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/pirwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/pirwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/pirwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
