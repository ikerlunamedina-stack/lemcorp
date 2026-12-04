"use client";
// Franja en Empresas clientes (solo el dueño de la plataforma): si faltan las tablas de la sección Personal,
// un botón las crea con la conexión que Pirwa ya tiene. Cuando ya están, no muestra nada.
import { useState } from "react";
import { Database, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";

const URL = "/api/v1/plataforma/personal";

export function PrepararPersonal() {
  const { datos, recargar } = useDatos<{ ok: boolean; listo: boolean; faltan: string[] }>(URL);
  const [creando, setCreando] = useState(false);
  if (!datos?.ok || datos.listo) return null;

  const preparar = async () => {
    setCreando(true);
    try {
      const r = await fetch(URL, { method: "POST" }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error ?? "No se pudo preparar");
      if (!r.listo) throw new Error(`Faltan todavía: ${r.faltan.join(", ")}`);
      toast({ title: "Sección Personal lista", description: "Horarios, asistencia, tareas y justificaciones ya funcionan en todas las empresas." });
      olvidarDatos(URL);
      recargar();
    } catch (e) {
      toast({ title: "No se pudo preparar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setCreando(false);
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warn/30 bg-warn/10 px-4 py-3">
      <div className="min-w-0 text-[12.5px]">
        <p className="flex items-center gap-1.5 font-semibold"><Database className="h-4 w-4 text-warn" /> Falta preparar la sección Personal</p>
        <p className="mt-0.5 text-muted-foreground">
          Crea las tablas de horarios, asistencia, tareas y justificaciones para todas las empresas. Solo agrega tablas nuevas: no borra ni cambia nada.
        </p>
      </div>
      <Button type="button" onClick={() => void preparar()} disabled={creando}>
        {creando && <Loader2 className="h-4 w-4 animate-spin" />} Preparar sección Personal
      </Button>
    </div>
  );
}
