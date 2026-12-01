"use client";
// Seguridad → Políticas y protocolos: qué hace Pirwa por cada pilar de la tríada CIA (confidencialidad, integridad,
// disponibilidad), verificación de integridad y copia de seguridad, políticas vigentes y el protocolo ante un incidente.
// Todo lo que se afirma aquí está implementado (ver CLAUDE.md → Seguridad); lo que depende del dueño se marca aparte.
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Download, EyeOff, HardDrive, Loader2, Scale, ShieldCheck, ShieldAlert, Siren } from "lucide-react";
import { Panel, StatusPill } from "@/components/lem/corp";
import { toast } from "@/hooks/use-toast";

interface Chequeo { id: string; titulo: string; n: number; grave: boolean; ayuda: string }

const PILARES = [
  {
    titulo: "Confidencialidad", sub: "Solo ve cada dato quien debe verlo", icono: EyeOff,
    puntos: [
      "Contraseñas guardadas con scrypt (no se pueden leer ni recuperar), mínimo 10 caracteres y sin palabras comunes",
      "Sesión en cookie protegida (httpOnly); en la base solo queda su huella, no el token. Vence a los 7 días",
      "Conexión cifrada obligatoria (HTTPS + HSTS de 2 años)",
      "Cada empresa ve solo sus datos; roles fijos y roles a medida limitan pantallas y acciones",
      "Bloqueo de peticiones desde otros sitios (CSRF) y de incrustar Pirwa en otras páginas",
      "Las respuestas con datos no se guardan en caché; los registros no guardan contraseñas ni lo tecleado completo",
    ],
  },
  {
    titulo: "Integridad", sub: "Los datos no se alteran sin dejar rastro", icono: Scale,
    puntos: [
      "El stock solo se mueve al validar, en una transacción con bloqueo: nunca queda a medias ni negativo",
      "Historial de cambios: quién creó, aprobó, validó o canceló cada cosa, y cuándo",
      "Registro del sistema: errores, accesos negados, bloqueos y entradas, con IP y equipo",
      "Verificación de integridad (abajo): busca stock negativo y datos mezclados entre empresas",
      "Política de contenido en modo reporte: avisa si algo intenta cargar código ajeno",
    ],
  },
  {
    titulo: "Disponibilidad", sub: "Pirwa responde cuando se necesita", icono: HardDrive,
    puntos: [
      "Alojado en Vercel (red mundial) y base de datos en Neon",
      "Límites contra abusos: intentos de entrada por cuenta y por conexión, peticiones por minuto, uso de Alana e importaciones",
      "Estado del sistema en /api/salud para que un monitor externo avise si Pirwa cae",
      "Copia de seguridad descargable de tu empresa (abajo)",
      "Cierre de emergencia de todas las sesiones si algo sale mal",
    ],
  },
];

const PROTOCOLO = [
  { paso: "1. Detectar", txt: "Revisa la campana (alertas de seguridad), Seguridad → Registro del sistema y los avisos de «entrada desde un equipo nuevo»." },
  { paso: "2. Contener", txt: "Cierra las sesiones sospechosas o usa «Cerrar todas» (emergencia). Desactiva al usuario comprometido en Usuarios y roles." },
  { paso: "3. Investigar", txt: "En el Registro del sistema filtra por persona o IP; en el Historial de cambios mira qué se hizo con esa cuenta. Exporta ambos como evidencia." },
  { paso: "4. Recuperar", txt: "Da un nuevo acceso (contraseña temporal) a los afectados. Si se alteraron datos, corrígelos con documentos (nunca borrando) y descarga una copia de seguridad." },
  { paso: "5. Informar y aprender", txt: "Si hubo datos personales expuestos, la Ley N.° 29733 y su reglamento obligan a comunicarlo a la Autoridad Nacional de Protección de Datos Personales (confirma plazos con tu abogado). Anota qué pasó y qué se cambió." },
];

export function SeguridadPoliticas() {
  const [chequeos, setChequeos] = useState<Chequeo[] | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [bajando, setBajando] = useState(false);

  async function revisar() {
    setRevisando(true);
    try {
      const r = await fetch("/api/v1/seguridad?vista=integridad", { cache: "no-store" });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "No se pudo revisar");
      setChequeos(j.chequeos);
    } catch (e) {
      toast({ title: "No se pudo revisar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setRevisando(false);
    }
  }

  async function descargar() {
    if (!confirm("La copia tiene datos personales (técnicos, clientes de las SOT, usuarios). Guárdala en un lugar seguro. ¿Descargar?")) return;
    setBajando(true);
    try {
      const r = await fetch("/api/v1/seguridad?vista=respaldo", { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error || "No se pudo descargar");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = r.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "pirwa-copia.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast({ title: "Copia de seguridad descargada" });
    } catch (e) {
      toast({ title: "No se pudo descargar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBajando(false);
    }
  }

  const problemas = chequeos?.filter((c) => c.n > 0) ?? [];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-3">
        {PILARES.map((p) => (
          <section key={p.titulo} className="rounded-lg border border-border bg-card p-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent"><p.icono className="h-4 w-4 text-primary" /></span>
              <div>
                <h2 className="text-[13.5px] font-semibold">{p.titulo}</h2>
                <p className="text-[11.5px] text-muted-foreground">{p.sub}</p>
              </div>
            </div>
            <ul className="space-y-1.5">
              {p.puntos.map((t) => (
                <li key={t} className="flex gap-2 text-[12px] leading-snug"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />{t}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Verificación de integridad" info="Revisa al momento que no haya datos imposibles ni mezclados entre empresas. Solo lee."
          actions={
            <button type="button" onClick={revisar} disabled={revisando} className="flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-[12px] font-medium hover:bg-accent disabled:opacity-50">
              {revisando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />} {chequeos ? "Revisar de nuevo" : "Revisar ahora"}
            </button>
          }>
          {!chequeos ? (
            <p className="text-[12.5px] text-muted-foreground">Pulsa «Revisar ahora» para comprobar stock, equipos, técnicos, usuarios y documentos.</p>
          ) : problemas.length === 0 ? (
            <p className="flex items-center gap-2 text-[13px] font-medium"><CheckCircle2 className="h-4 w-4 text-ok" /> Todo íntegro: {chequeos.length} comprobaciones sin problemas.</p>
          ) : (
            <ul className="space-y-2">
              {chequeos.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-medium">{c.titulo}</p>
                    {c.n > 0 && <p className="text-[11.5px] text-muted-foreground">{c.ayuda}</p>}
                  </div>
                  <StatusPill tone={c.n === 0 ? "ok" : c.grave ? "danger" : "warn"}>{c.n === 0 ? "Bien" : c.n}</StatusPill>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Copia de seguridad" info="Archivo con los datos de tu empresa para tenerlos fuera de Pirwa. Sin contraseñas.">
          <p className="mb-3 text-[12.5px] leading-relaxed text-muted-foreground">
            Estructura, productos, stock, equipos, técnicos, socios, usuarios (sin contraseñas) y los documentos y SOT del último año, en un archivo JSON.
            Descárgala cada semana y guárdala en un lugar seguro. Queda anotado quién la descargó.
          </p>
          <button type="button" onClick={descargar} disabled={bajando} className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12.5px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {bajando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Descargar copia
          </button>
        </Panel>
      </div>

      <Panel title="Protocolo ante un incidente de seguridad" info="Qué hacer si sospechas que alguien entró sin permiso o que se alteraron datos.">
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {PROTOCOLO.map((p) => (
            <li key={p.paso} className="rounded-md border border-border p-3">
              <p className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold"><Siren className="h-3.5 w-3.5 text-danger" /> {p.paso}</p>
              <p className="text-[12px] leading-snug text-muted-foreground">{p.txt}</p>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]">
          <Link href="/usuarios" className="rounded-md border border-border px-2.5 py-1 hover:bg-accent">Usuarios y roles</Link>
          <Link href="/historial" className="rounded-md border border-border px-2.5 py-1 hover:bg-accent">Historial de cambios</Link>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Políticas vigentes">
          <dl className="grid grid-cols-[minmax(0,160px)_1fr] gap-x-3 gap-y-2 text-[12.5px]">
            <dt className="text-muted-foreground">Contraseñas</dt><dd>10+ caracteres, letras y números, sin palabras comunes ni tu usuario. Temporal obligatoria de cambiar.</dd>
            <dt className="text-muted-foreground">Bloqueo de cuenta</dt><dd>5 intentos fallidos = 15 minutos.</dd>
            <dt className="text-muted-foreground">Bloqueo por conexión</dt><dd>20 intentos fallidos desde una IP en 15 minutos = esa IP espera 15 minutos.</dd>
            <dt className="text-muted-foreground">Sesiones</dt><dd>Vencen a los 7 días. Cambiar la contraseña cierra las demás. Aviso si entras desde un equipo nuevo.</dd>
            <dt className="text-muted-foreground">Uso</dt><dd>300 peticiones por minuto por usuario · Alana 30 preguntas cada 10 min · 20 archivos cada 10 min · datos hasta 5 MB · archivos hasta 10 MB.</dd>
            <dt className="text-muted-foreground">Registros</dt><dd>Registro del sistema 6 meses. Historial de cambios sin fecha de borrado.</dd>
            <dt className="text-muted-foreground">Accesos</dt><dd>Principio de mínimo privilegio: cada rol ve solo lo suyo; el administrador revisa Seguridad cada semana.</dd>
          </dl>
        </Panel>

        <Panel title="Depende de ti (fuera de Pirwa)">
          <ul className="space-y-2 text-[12.5px]">
            {[
              "Repositorio de GitHub en privado",
              "Copias automáticas y restauración a un momento dado en Neon (revisa tu plan)",
              "Dominio propio en Vercel y Firewall de Vercel activado",
              "Monitor externo de disponibilidad apuntando a /api/salud",
              "Servidor de logs externo (Log Drain de Vercel) para guardar los logs fuera de Vercel",
              "Verificación en dos pasos en tus cuentas de Vercel, GitHub, Neon y correo",
            ].map((t) => (
              <li key={t} className="flex gap-2"><ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" />{t}</li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
