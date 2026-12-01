// POST /api/csp-report — el navegador avisa aquí cuando algo no cumple la política de contenido (CSP en modo reporte,
// ver next.config.ts). Público (lo llama el navegador sin pedir permiso), solo anota en el Registro del sistema:
// un aviso por tipo de bloqueo y origen cada 10 minutos, con tope de tamaño. Nunca responde con datos.
import { registrarEvento, tocaRegistrar } from "@/lib/server/eventos";
import { excedeUso, ipDe } from "@/lib/server/limite-intentos";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const ip = ipDe(req) ?? "?";
    if (Number(req.headers.get("content-length") ?? 0) > 20_000 || excedeUso(`csp:${ip}`, 30, 60_000)) return new Response(null, { status: 204 });
    const texto = (await req.text()).slice(0, 20_000);
    const datos = JSON.parse(texto || "{}");
    const r = (datos["csp-report"] ?? datos?.[0]?.body ?? datos) as Record<string, unknown>;
    const directiva = String(r["violated-directive"] ?? r["effective-directive"] ?? r.effectiveDirective ?? "?").slice(0, 80);
    const bloqueado = String(r["blocked-uri"] ?? r.blockedURL ?? "?").slice(0, 200);
    const pagina = String(r["document-uri"] ?? r.documentURL ?? "").replace(/^https?:\/\/[^/]+/, "").slice(0, 200);
    if (tocaRegistrar(`csp|${directiva}|${bloqueado}`, 10 * 60_000)) {
      registrarEvento({ nivel: "aviso", tipo: "Contenido fuera de la política (CSP)", estado: 0, detalle: `${directiva} · ${bloqueado}${pagina ? ` · en ${pagina}` : ""}` });
    }
  } catch {
    // reporte mal formado: se ignora
  }
  return new Response(null, { status: 204 });
}
