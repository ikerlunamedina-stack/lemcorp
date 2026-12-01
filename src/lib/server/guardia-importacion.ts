// Control común de las rutas de importación del sistema anterior (/api/import-*): leen archivos subidos (Excel, PDF).
// Solo las usan administrador, logística y almacenero, y el archivo no puede pasar de 10 MB
// (frena archivos armados para colgar o engañar al lector de Excel).
import { NextResponse } from "next/server";
import { usuarioActual } from "@/lib/server/auth";
import { excedeUso } from "@/lib/server/limite-intentos";

export const MAX_BYTES_IMPORTACION = 10 * 1024 * 1024;

/** Devuelve la respuesta de rechazo, o null si se puede seguir. */
export async function bloqueoImportacion(req: Request): Promise<NextResponse | null> {
  const u = await usuarioActual();
  if (!u) return NextResponse.json({ ok: false, error: "Debes iniciar sesión" }, { status: 401 });
  if (u.debeCambiarPassword || !["ADMIN", "SUPERVISOR", "ALMACENERO"].includes(u.rol)) {
    return NextResponse.json({ ok: false, error: "No tienes permiso para importar archivos" }, { status: 403 });
  }
  if (excedeUso(`importar:${u.id}`, 20, 10 * 60_000)) {
    return NextResponse.json({ ok: false, error: "Subiste muchos archivos seguidos. Espera unos minutos." }, { status: 429 });
  }
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (!largo || largo > MAX_BYTES_IMPORTACION) {
    return NextResponse.json({ ok: false, error: "El archivo no puede pasar de 10 MB" }, { status: 413 });
  }
  return null;
}
