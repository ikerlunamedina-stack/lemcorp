// GET /api/salud — estado del sistema para monitores de disponibilidad (UptimeRobot, Better Stack…).
// Público y sin datos: solo dice si Pirwa y su base de datos responden y en cuánto tiempo. 200 = todo bien, 503 = falla.
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const inicio = Date.now();
  let base = "ok";
  try {
    await Promise.race([db.$queryRaw`SELECT 1`, new Promise((_, rechazar) => setTimeout(() => rechazar(new Error("tiempo")), 5000))]);
  } catch {
    base = "falla";
  }
  const ok = base === "ok";
  return Response.json({ ok, servicio: "pirwa", base, ms: Date.now() - inicio, hora: new Date().toISOString() }, { status: ok ? 200 : 503 });
}
