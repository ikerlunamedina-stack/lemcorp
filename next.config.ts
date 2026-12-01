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
        source: "/(.*)",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, max-age=0" },
          { key: "Pragma", value: "no-cache" },
          { key: "Expires", value: "0" },
          // ── Seguridad del navegador ──
          // Nadie puede meter Pirwa dentro de otra página (evita engaños tipo "clickjacking")
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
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
