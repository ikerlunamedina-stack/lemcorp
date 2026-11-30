"use client";
// Franja discreta en Inicio para el administrador mientras le faltan Primeros pasos.
// Se puede ocultar (se recuerda en este equipo, por persona y empresa) y la guía sigue en el menú Sistema → Administración.
// Cuando la empresa completa los pasos, la franja ya no vuelve (ni se consulta): lo de después lo cubre Puesta a punto.
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Flag, X } from "lucide-react";
import { useAuth } from "@/components/lem/auth-provider";
import { useDatos } from "@/lib/hooks/use-datos";

interface Datos { ok: boolean; error?: string; pasos: { id: string; titulo: string; hecho: boolean; opcional?: boolean }[]; listos: number; total: number }

function leerOculto(clave: string) {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(clave) === "1";
  } catch {
    return false;
  }
}

export function AvisoPrimerosPasos() {
  const { usuario } = useAuth();
  const [ocultadoAhora, setOcultadoAhora] = useState(false);
  const clave = usuario?.rol === "ADMIN" ? `pirwa:primeros-pasos-oculto:${usuario.empresaId}:${usuario.id}` : null;
  const oculto = !clave || ocultadoAhora || leerOculto(clave);
  const { datos } = useDatos<Datos>(oculto ? null : "/api/v1/primeros-pasos");
  const completo = !!datos && datos.listos >= datos.total;
  useEffect(() => {
    if (!completo || !clave) return;
    try { window.localStorage.setItem(clave, "1"); } catch { /* sin almacenamiento: se volverá a consultar */ }
  }, [completo, clave]);
  if (oculto || !datos || completo) return null;
  const siguiente = datos.pasos.find((p) => !p.hecho && !p.opcional);

  const ocultar = () => {
    try { window.localStorage.setItem(clave, "1"); } catch { /* sin almacenamiento: se oculta solo ahora */ }
    setOcultadoAhora(true);
  };

  return (
    <div className="mb-4 flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
      <Flag className="h-4 w-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 truncate text-[13px]">
        <span className="font-medium">Primeros pasos</span>
        <span className="text-muted-foreground"> · {datos.listos} de {datos.total} listos{siguiente ? ` · sigue: ${siguiente.titulo}` : ""}</span>
      </p>
      <Link href="/primeros-pasos" className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-primary hover:underline">
        Continuar <ArrowRight className="h-3.5 w-3.5" />
      </Link>
      <button type="button" onClick={ocultar} aria-label="Ocultar" title="Ocultar" className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
