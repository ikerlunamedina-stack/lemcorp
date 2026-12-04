"use client";
// Marcar asistencia (entrada / salida) con la ubicación del equipo. La usan /asistencia y el Inicio del técnico.
// Si el navegador no da la ubicación (permiso negado, PC sin GPS), se puede marcar igual: queda "sin ubicación"
// y así lo ve logística en Asistencia del equipo.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Fingerprint, Loader2, LogIn, LogOut, MapPin, MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { duracion, enlaceMapa, horaPeru, minutosTrabajados, textoBloques, type BloqueHorario, type TipoMarca } from "@/lib/personal-meta";
import { cn } from "@/lib/utils";

export interface Marca { id: string; tipo: TipoMarca; fecha: string; dia: string; lat: number | null; lng: number | null; precision: number | null; minutosTarde: number | null }
interface DiaHorario { diaSemana: number; jornada: BloqueHorario[]; despacho: BloqueHorario[]; refrigerio: BloqueHorario[] }
export interface RespuestaAsistencia {
  ok: boolean; error?: string;
  ahora: { dia: string; diaSemana: number; minutos: number };
  siguiente: TipoMarca;
  hoy: DiaHorario;
  semana: DiaHorario[];
  marcasHoy: Marca[];
  marcas: Marca[];
  horarioPropio: boolean;
  /** Si su rol (o él) marca asistencia en su empresa. Por defecto, todos menos el administrador. */
  debeMarcar?: boolean;
}

export const URL_ASISTENCIA = "/api/v1/asistencia";
export const horaDe = (iso: string) => new Date(iso).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" });

type Ubicacion = { lat: number; lng: number; precision: number } | null;

/** Pide la ubicación al navegador (máx. 12 s). null si no se pudo. */
function pedirUbicacion(): Promise<Ubicacion> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  });
}

/** Reloj en hora de Perú que se actualiza cada 20 s */
function useReloj() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 20_000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

export function TarjetaAsistencia({ compacta, className }: { compacta?: boolean; className?: string }) {
  const { datos, error, cargando, recargar } = useDatos<RespuestaAsistencia>(URL_ASISTENCIA);
  const reloj = useReloj();
  const [paso, setPaso] = useState<"" | "ubicando" | "guardando">("");
  const [sinUbicacion, setSinUbicacion] = useState(false);

  const enviar = async (ubicacion: Ubicacion) => {
    if (!datos) return;
    setPaso("guardando");
    try {
      const r = await fetch(URL_ASISTENCIA, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipo: datos.siguiente, lat: ubicacion?.lat ?? null, lng: ubicacion?.lng ?? null, precision: ubicacion?.precision ?? null }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error ?? "No se pudo marcar");
      const m = j.marca as Marca;
      toast({
        title: m.tipo === "ENTRADA" ? `Entrada marcada · ${horaDe(m.fecha)}` : `Salida marcada · ${horaDe(m.fecha)}`,
        description: m.minutosTarde ? `Llegaste ${duracion(m.minutosTarde)} tarde.` : ubicacion ? "Con tu ubicación." : "Sin ubicación.",
      });
      setSinUbicacion(false);
      olvidarDatos(URL_ASISTENCIA);
      recargar();
    } catch (e) {
      toast({ title: "No se pudo marcar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setPaso("");
    }
  };

  const marcar = async () => {
    setPaso("ubicando");
    const ubicacion = await pedirUbicacion();
    if (!ubicacion) { setPaso(""); setSinUbicacion(true); return; }
    await enviar(ubicacion);
  };

  if (cargando) return <div className={cn("h-40 animate-pulse rounded-xl border border-border bg-card", className)} />;
  if (error || !datos) {
    return <div className={cn("rounded-xl border border-border bg-card p-4 text-[12.5px] text-muted-foreground", className)}>No se pudo cargar tu asistencia{error ? `: ${error}` : ""}.</div>;
  }

  // Su rol no marca asistencia (p. ej. el administrador): en el Inicio no se muestra nada; en la página, un aviso
  if (datos.debeMarcar === false) {
    if (compacta) return null;
    return (
      <div className={cn("rounded-xl border border-border bg-card p-4 text-[12.5px]", className)}>
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><Fingerprint className="h-3.5 w-3.5" /> Mi asistencia</p>
        <p className="mt-2 font-medium">Tu rol no marca asistencia.</p>
        <p className="mt-1 text-muted-foreground">Lo decide el administrador en Personal → Horarios por rol.</p>
      </div>
    );
  }

  const minutosAhora = horaPeru(reloj).minutos;
  const marcasHoy = [...datos.marcasHoy].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const conMin = marcasHoy.map((m) => ({ tipo: m.tipo, minutos: horaPeru(new Date(m.fecha)).minutos }));
  const trabajado = minutosTrabajados(conMin, minutosAhora);
  const enTurno = datos.siguiente === "SALIDA";
  const entrada = marcasHoy.find((m) => m.tipo === "ENTRADA");
  const jornada = datos.hoy.jornada;
  const ocupado = paso !== "";

  return (
    <section className={cn("rounded-xl border border-border bg-card p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Fingerprint className="h-3.5 w-3.5" /> Mi asistencia
          </p>
          <p className="mt-1 text-[28px] font-semibold leading-none tabular-nums">
            {reloj.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" })}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {jornada.length ? <>Tu horario hoy: <b className="text-foreground">{textoBloques(jornada)}</b></> : "Hoy no tienes horario de entrada"}
            {datos.hoy.despacho.length > 0 && <> · Despacho {textoBloques(datos.hoy.despacho)}</>}
            {datos.hoy.refrigerio.length > 0 && <> · Refrigerio {textoBloques(datos.hoy.refrigerio)}</>}
          </p>
        </div>
        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", enTurno ? "bg-ok/15 text-ok" : "bg-muted text-muted-foreground")}>
          {enTurno ? "En turno" : marcasHoy.length ? "Fuera de turno" : "Sin marcar"}
        </span>
      </div>

      {entrada && (
        <p className="mt-3 text-[12.5px]">
          Entraste a las <b>{horaDe(entrada.fecha)}</b>
          {entrada.minutosTarde ? <span className="text-warn"> · {duracion(entrada.minutosTarde)} tarde</span> : jornada.length ? <span className="text-ok"> · a tiempo</span> : null}
          {trabajado > 0 && <> · llevas <b>{duracion(trabajado)}</b></>}
        </p>
      )}

      <div className="mt-4 space-y-2">
        <Button type="button" size="lg" onClick={() => void marcar()} disabled={ocupado}
          className={cn("h-14 w-full text-[15px] font-semibold", enTurno && "bg-foreground text-background hover:bg-foreground/90")}>
          {ocupado ? <Loader2 className="h-5 w-5 animate-spin" /> : enTurno ? <LogOut className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
          {paso === "ubicando" ? "Tomando tu ubicación…" : paso === "guardando" ? "Guardando…" : enTurno ? "Marcar salida" : "Marcar entrada"}
        </Button>
        {sinUbicacion && (
          <div className="rounded-lg border border-warn/30 bg-warn/10 p-3 text-[12.5px]">
            <p className="flex items-center gap-1.5 font-medium"><MapPinOff className="h-4 w-4 text-warn" /> No se pudo tomar tu ubicación</p>
            <p className="mt-1 text-muted-foreground">Activa la ubicación del celular y permite que Pirwa la use, luego vuelve a intentar. Si no puedes, marca sin ubicación: tu jefe lo verá así.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void marcar()} disabled={ocupado}><MapPin className="h-4 w-4" /> Reintentar</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void enviar(null)} disabled={ocupado}>Marcar sin ubicación</Button>
            </div>
          </div>
        )}
      </div>

      {!compacta && marcasHoy.length > 0 && (
        <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
          {marcasHoy.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12.5px]">
              <span className="flex items-center gap-2">
                {m.tipo === "ENTRADA" ? <LogIn className="h-4 w-4 text-ok" /> : <LogOut className="h-4 w-4 text-muted-foreground" />}
                {m.tipo === "ENTRADA" ? "Entrada" : "Salida"} · <b className="tabular-nums">{horaDe(m.fecha)}</b>
              </span>
              {m.lat != null && m.lng != null
                ? <a href={enlaceMapa(m.lat, m.lng)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[12px] text-primary hover:underline"><MapPin className="h-3.5 w-3.5" /> Ver lugar</a>
                : <span className="text-[12px] text-muted-foreground">sin ubicación</span>}
            </li>
          ))}
        </ul>
      )}
      {compacta && (
        <Link href="/asistencia" className="mt-3 flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
          <Clock className="h-3.5 w-3.5" /> Ver mi horario y mis marcas
        </Link>
      )}
    </section>
  );
}
