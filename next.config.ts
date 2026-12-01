import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // No anunciar con qué está hecho el servidor
  poweredByHeader: false,
  // Headers para prevenir cache del navegador — fuerza al navegador a descargar
  // siempre el HTML y JS del servidor. Crítico para que el inline script de cleanup
  // del chat se ejecute SIEMPRE, sin importar el cache del navegador del usuario.
  async headers() {
    return [
      {
        // Las respuestas de las APIs tienen datos privados: ni el navegador ni ningún intermediario las guarda
        source: "/api/(.*)",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
          { key: "Pragma", value: "no-cache" },
          { key: "Expires", value: "0" },
          // ── Seguridad del navegador ──
          // Nadie puede meter Pirwa dentro de otra página (evita engaños tipo "clickjacking")
          { key: "X-Frame-Options", value: "DENY" },
          // Aislamiento: otra pestaña o sitio no puede manejar la ventana de Pirwa ni incrustar sus archivos
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
          { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          // Política completa en MODO REPORTE: no bloquea nada; si algo intenta cargar código, conectarse o mostrar
          // contenido de un sitio que no está en la lista, el navegador lo avisa a /api/csp-report y queda en el
          // Registro del sistema. Cuando no lleguen avisos legítimos, se puede pasar a obligatoria.
          {
            key: "Content-Security-Policy-Report-Only",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob:",
              "font-src 'self' data:",
              "connect-src 'self' https://vitals.vercel-insights.com https://va.vercel-scripts.com",
              "media-src 'self' data: blob:",
              "worker-src 'self' blob:",
              "manifest-src 'self'",
              "frame-src 'self'",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
              "report-uri /api/csp-report",
            ].join("; "),
          },
          // Siempre conexión segura (https) durante 2 años, también en subdominios
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // El navegador no "adivina" tipos de archivo; no se filtra la dirección completa a otros sitios
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Cámara y micrófono solo para Pirwa misma (escaneo, voz); nada de ubicación, pagos ni USB
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
