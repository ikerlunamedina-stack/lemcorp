import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/lem/theme-provider";
import { MarcoApp } from "@/components/lem/app-shell";
import { AuthProvider } from "@/components/lem/auth-provider";

// Tipografía corporativa (se descarga en el build y se sirve desde el propio dominio)
const inter = Inter({ subsets: ["latin"], variable: "--font-app", display: "swap" });

export const metadata: Metadata = {
  title: "Pirwa — tu almacén virtual",
  description:
    "Control de almacén para contratas de telecomunicaciones: stock por zona y cuadrilla, series de equipos y liquidaciones por SOT.",
  keywords: ["Pirwa", "sistema de almacén", "WMS", "contratas de telecomunicaciones", "software logística"],
  applicationName: "Pirwa",
  // Instalada en el iPhone ("Agregar a inicio"): pantalla completa, con su nombre y la barra de estado sobre el fondo
  appleWebApp: { capable: true, title: "Pirwa", statusBarStyle: "black-translucent" },
  robots: { index: true, follow: true },
  openGraph: {
    title: "Pirwa — tu almacén virtual",
    description: "Control de almacén para contratas: del almacén de zona a la cuadrilla, y de la cuadrilla al cliente.",
    siteName: "Pirwa",
    type: "website",
    locale: "es_PE",
  },
  twitter: { card: "summary_large_image", title: "Pirwa", description: "Tu almacén virtual." },
};

export const viewport: Viewport = {
  themeColor: "#211f1b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Inline script: aplica el tema oscuro/claro antes de pintar para evitar FOUC.
  // Default es oscuro; respeta lo guardado por el usuario en localStorage.
  const themeScript = `(function(){try{var raw=localStorage.getItem('lemcorp-v3');var tema='oscuro';if(raw){var s=JSON.parse(raw);tema=(s&&s.state&&s.state.settings&&s.state.settings.tema)||'oscuro';}var prefersDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var isDark=tema==='oscuro'||(tema==='sistema'&&prefersDark);var root=document.documentElement;if(isDark){root.classList.add('dark');root.classList.remove('light');}else{root.classList.remove('dark');root.classList.add('light');}}catch(e){document.documentElement.classList.add('dark');}})();`;

  // Inline script CRÍTICO: limpieza agresiva de caches viejos de chat con respuestas de Wikipedia.
  // Se ejecuta en el HTML antes que cualquier bundle JS — garantiza que aun si el navegador
  // tiene el bundle JS cacheado, los datos viejos con respuestas de Wikipedia se eliminan.
  // VERSIÓN 2: también detecta conversaciones con "(Fuente: Wikipedia)" DENTRO del cache v3
  // actual y si las encuentra, las elimina. Esto cubre el caso en que el usuario ya tenía
  // la versión v3 con respuestas de Wikipedia inyectadas por un bundle JS viejo intermedio.
  const cleanupChatScript = `(function(){try{var KEEP='nuclon-ia-chat-v3';var removed=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(!k)continue;if((/^nuclon-ia-chat-v\\d+$/.test(k)||k.indexOf('ia-chat')>=0)&&k!==KEEP){removed.push(k);}}for(var j=0;j<removed.length;j++){localStorage.removeItem(removed[j]);}if(removed.length>0){console.info('[ALANA-CLEANUP] Eliminados caches viejos:',removed);}var raw=localStorage.getItem(KEEP);if(raw){try{var parsed=JSON.parse(raw);if(parsed&&Array.isArray(parsed.messages)){var orig=parsed.messages.length;var clean=parsed.messages.filter(function(m){return m&&typeof m.content==='string'&&m.content.indexOf('Fuente: Wikipedia')<0;});if(clean.length!==orig){parsed.messages=clean;localStorage.setItem(KEEP,JSON.stringify(parsed));console.info('[ALANA-CLEANUP] Filtrados',(orig-clean.length),'mensajes con Wikipedia del cache v3 actual');}}}catch(e2){}}}catch(e){}})();`;

  return (
    <html lang="es" className={`dark ${inter.variable}`} suppressHydrationWarning>
      <head>
        {/* Meta tags para prohibir cache del navegador — fuerza al navegador a descargar
            siempre el HTML y JS del servidor. Combinado con los headers HTTP de next.config.ts,
            esto garantiza que el inline script de cleanup se ejecute SIEMPRE. */}
        <meta httpEquiv="Cache-Control" content="no-store, no-cache, must-revalidate, max-age=0" />
        <meta httpEquiv="Pragma" content="no-cache" />
        <meta httpEquiv="Expires" content="0" />
        {/* Limpieza agresiva de caches viejos con Wikipedia — debe ir PRIMERO */}
        <script dangerouslySetInnerHTML={{ __html: cleanupChatScript }} />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased font-sans" style={{ backgroundColor: "var(--background)", color: "var(--foreground)" }}>
        <ThemeProvider>
          <AuthProvider><MarcoApp>{children}</MarcoApp></AuthProvider>
        </ThemeProvider>
        <Toaster />
        {/* Visitas y velocidad reales (panel de Vercel → Analytics / Speed Insights); sin cookies ni datos personales */}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
