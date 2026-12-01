"use client";
// Seguridad de la empresa (solo ADMIN): sesiones abiertas (con botón para cerrarlas), intentos fallidos de entrada,
// cuentas bloqueadas, invitaciones sin usar, usuarios que no entran hace tiempo y una lista de buenas prácticas.
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, KeyRound, Lock, LogIn, MonitorSmartphone, ShieldCheck, ShieldAlert, UserX } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, KpiCard, PageBody, Panel, StatusPill, type Columna } from "@/components/lem/corp";
import { toast } from "@/hooks/use-toast";
import { useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

interface SesionFila { id: string; usuarioId: string; usuario: string; rol: string; ip: string | null; dispositivo: string; desde: string; vence: string; actual: boolean }
interface Evento { id: string; createdAt: string; usuario: string; accion: string; detalle: string | null }
interface Cuenta { id: string; nombre: string; usuario: string; hasta?: string | null; desde?: string; ultimoAcceso?: string | null }
interface DatosSeguridad {
  ok: boolean; error?: string;
  resumen: { sesiones: number; bloqueados: number; fallidos30: number; entradas7: number; pendientes: number; sinEntrar: number };
  sesiones: SesionFila[]; fallidos: Evento[]; bloqueados: Cuenta[]; pendientes: Cuenta[]; sinEntrar: Cuenta[];
  configuracion: { dueñoConfigurado: boolean; correoConfigurado: boolean; admins: number };
}

const ROL: Record<string, string> = { ADMIN: "Administrador", SUPERVISOR: "Logística", ALMACENERO: "Almacenero", TECNICO: "Técnico", CONSULTA: "Consulta" };
const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const haceDias = (iso: string | null | undefined) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);

export default function SeguridadPage() {
  const { usuario } = useAuth();
  const esAdmin = usuario?.rol === "ADMIN";
  const { datos, error, cargando, recargar } = useDatos<DatosSeguridad>(esAdmin ? "/api/v1/seguridad" : null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  async function accion(clave: string, cuerpo: Record<string, string>, hecho: string) {
    setOcupado(clave);
    try {
      const r = await fetch("/api/v1/seguridad", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "No se pudo completar");
      toast({ title: hecho });
      recargar();
    } catch (e) {
      toast({ title: "No se pudo completar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setOcupado(null);
    }
  }
  const cerrar = (s: SesionFila) => {
    if (s.actual && !confirm("Esta sesión es tuya. Si es la de este equipo, tendrás que volver a entrar. ¿Cerrarla?")) return;
    void accion(s.id, { accion: "cerrar_sesion", sesionId: s.id }, `Sesión de ${s.usuario} cerrada`);
  };
  const cerrarTodas = (s: SesionFila) => {
    if (!confirm(`¿Cerrar todas las sesiones de ${s.usuario}? Tendrá que volver a entrar en todos sus equipos.`)) return;
    void accion(`todas-${s.usuarioId}`, { accion: "cerrar_todas", usuarioId: s.usuarioId }, `Sesiones de ${s.usuario} cerradas`);
  };

  const r = datos?.resumen;
  const columnasSesion: Columna<SesionFila>[] = [
    {
      id: "usuario", header: "Persona", hideable: false, sortValue: (s) => s.usuario,
      cell: (s) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{s.usuario} {s.actual && <span className="ml-1 text-[11px] font-normal text-muted-foreground">(tú)</span>}</p>
          <p className="text-[11.5px] text-muted-foreground">{ROL[s.rol] ?? s.rol}</p>
        </div>
      ),
    },
    { id: "dispositivo", header: "Equipo", sortValue: (s) => s.dispositivo, cell: (s) => <span className="whitespace-nowrap">{s.dispositivo}</span> },
    { id: "ip", header: "IP", sortValue: (s) => s.ip ?? "", cell: (s) => <span className="font-mono text-[12px] text-muted-foreground">{s.ip ?? "—"}</span> },
    { id: "desde", header: "Entró", sortValue: (s) => s.desde, exportValue: (s) => fechaHora(s.desde), cell: (s) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{fechaHora(s.desde)}</span> },
    {
      id: "acciones", header: "", hideable: false,
      cell: (s) => (
        <div className="flex justify-end gap-1.5">
          <button type="button" disabled={!!ocupado} onClick={() => cerrar(s)}
            className="h-7 rounded-md border border-border px-2.5 text-[12px] font-medium hover:bg-accent disabled:opacity-50">
            {ocupado === s.id ? "Cerrando…" : "Cerrar"}
          </button>
          {!s.actual && (
            <button type="button" disabled={!!ocupado} onClick={() => cerrarTodas(s)} title="Cerrar todas sus sesiones"
              className="hidden h-7 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50 sm:inline-block">
              Todas
            </button>
          )}
        </div>
      ),
    },
  ];
  const columnasFallidos: Columna<Evento>[] = [
    { id: "fecha", header: "Fecha", hideable: false, sortValue: (e) => e.createdAt, exportValue: (e) => fechaHora(e.createdAt), cell: (e) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{fechaHora(e.createdAt)}</span> },
    { id: "usuario", header: "Cuenta", sortValue: (e) => e.usuario, cell: (e) => <span className="font-medium">{e.usuario}</span> },
    { id: "accion", header: "Qué pasó", sortValue: (e) => e.accion, cell: (e) => <StatusPill tone={/bloqueada/.test(e.accion) ? "danger" : "warn"}>{/bloqueada/.test(e.accion) ? "Cuenta bloqueada" : "Contraseña incorrecta"}</StatusPill> },
    { id: "detalle", header: "Desde (IP) · intento", sortValue: (e) => e.detalle ?? "", cell: (e) => <span className="font-mono text-[12px] text-muted-foreground">{e.detalle ?? ""}</span> },
  ];

  const practicas = datos ? [
    { ok: (r?.bloqueados ?? 0) === 0, txt: "Ninguna cuenta bloqueada por intentos fallidos", ayuda: "Si hay alguna, confirma con la persona que fue ella antes de desbloquearla." },
    { ok: (r?.fallidos30 ?? 0) < 10, txt: "Pocos intentos fallidos en 30 días", ayuda: "Muchos intentos seguidos desde una IP desconocida pueden ser alguien probando contraseñas." },
    { ok: (r?.pendientes ?? 0) === 0, txt: "Todas las invitaciones fueron usadas", ayuda: "Una contraseña temporal sin cambiar es una puerta abierta: pide que entren o desactiva la cuenta." },
    { ok: (r?.sinEntrar ?? 0) === 0, txt: "Sin cuentas activas abandonadas (+30 días sin entrar)", ayuda: "Desactiva en Usuarios y roles a quien ya no trabaja con ustedes." },
    { ok: datos.configuracion.admins <= 3, txt: `Pocos administradores (${datos.configuracion.admins})`, ayuda: "Da el rol de administrador solo a quien lo necesita; para el resto usa roles a medida." },
  ] : [];

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Administración</p>
          <h1 className="flex items-center gap-2 text-[18px] font-bold tracking-tight"><ShieldCheck className="h-5 w-5 text-muted-foreground" /> Seguridad</h1>
          <p className="text-[12px] text-muted-foreground">Quién está conectado, quién intentó entrar sin éxito y qué cuentas conviene revisar.</p>
        </div>

        {usuario && !esAdmin ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">El panel de seguridad lo ve solo el administrador.</p>
        ) : (
          <>
            {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard label="Sesiones abiertas" value={cargando ? "…" : r?.sesiones ?? 0} icon={MonitorSmartphone} sub="Equipos con Pirwa abierto" />
              <KpiCard label="Entradas (7 días)" value={cargando ? "…" : r?.entradas7 ?? 0} icon={LogIn} accent="ok" sub="Ingresos correctos" />
              <KpiCard label="Intentos fallidos" value={cargando ? "…" : r?.fallidos30 ?? 0} icon={ShieldAlert} accent={(r?.fallidos30 ?? 0) >= 10 ? "danger" : "warn"} sub="Últimos 30 días" />
              <KpiCard label="Cuentas bloqueadas" value={cargando ? "…" : r?.bloqueados ?? 0} icon={Lock} accent={(r?.bloqueados ?? 0) > 0 ? "danger" : "ok"} sub="5 intentos fallidos = 15 min" />
            </div>

            <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
              <div className="min-w-0 space-y-4">
                <Panel title="Sesiones abiertas" info="Cada equipo donde alguien de tu empresa tiene Pirwa abierto. Si no reconoces una, ciérrala y cámbiale la contraseña a esa persona." flush>
                  <DataTable
                    columns={columnasSesion} rows={datos?.sesiones ?? []} getRowId={(s) => s.id} loading={cargando} dense exportar="sesiones-abiertas"
                    defaultSort={{ id: "desde", dir: "desc" }} emptyMessage="No hay sesiones abiertas."
                    search={{ placeholder: "Buscar persona, equipo o IP…", match: (s, q) => `${s.usuario} ${s.dispositivo} ${s.ip ?? ""}`.toLowerCase().includes(q) }}
                  />
                </Panel>
                <Panel title="Intentos fallidos de entrada (30 días)" info="Contraseña equivocada o cuenta bloqueada. Se registra desde el 30/11/2026." flush>
                  <DataTable
                    columns={columnasFallidos} rows={datos?.fallidos ?? []} getRowId={(e) => e.id} loading={cargando} dense exportar="intentos-fallidos"
                    defaultSort={{ id: "fecha", dir: "desc" }} emptyMessage="Sin intentos fallidos. Todo en orden."
                  />
                </Panel>
              </div>

              <div className="space-y-4">
                <Panel title="Cuentas a revisar">
                  {cargando ? <p className="text-[12.5px] text-muted-foreground">Revisando…</p> : (
                    <div className="space-y-4">
                      <Grupo icono={Lock} titulo="Bloqueadas" vacio="Ninguna">
                        {datos?.bloqueados.map((c) => (
                          <Fila key={c.id} nombre={c.nombre} sub={`hasta ${c.hasta ? fechaHora(c.hasta) : "—"}`}>
                            <button type="button" disabled={!!ocupado}
                              onClick={() => confirm(`¿Desbloquear a ${c.nombre}? Hazlo solo si confirmaste que los intentos fueron suyos.`) && void accion(`desb-${c.id}`, { accion: "desbloquear", usuarioId: c.id }, `${c.nombre} desbloqueado`)}
                              className="h-7 rounded-md border border-border px-2.5 text-[12px] font-medium hover:bg-accent disabled:opacity-50">
                              {ocupado === `desb-${c.id}` ? "…" : "Desbloquear"}
                            </button>
                          </Fila>
                        ))}
                      </Grupo>
                      <Grupo icono={KeyRound} titulo="Invitación sin usar (contraseña temporal)" vacio="Ninguna">
                        {datos?.pendientes.map((c) => <Fila key={c.id} nombre={c.nombre} sub={`invitado hace ${haceDias(c.desde) ?? 0} día(s)`} />)}
                      </Grupo>
                      <Grupo icono={UserX} titulo="Sin entrar hace más de 30 días" vacio="Ninguna">
                        {datos?.sinEntrar.map((c) => <Fila key={c.id} nombre={c.nombre} sub={c.ultimoAcceso ? `última vez hace ${haceDias(c.ultimoAcceso)} días` : "nunca entró"} />)}
                      </Grupo>
                      {(datos?.pendientes.length || datos?.sinEntrar.length) ? (
                        <Link href="/usuarios" className="inline-block text-[12.5px] font-medium text-primary hover:underline">Ir a Usuarios y roles →</Link>
                      ) : null}
                    </div>
                  )}
                </Panel>

                <Panel title="Buenas prácticas">
                  <ul className="space-y-2.5">
                    {practicas.map((p) => (
                      <li key={p.txt} className="flex gap-2">
                        {p.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />}
                        <div>
                          <p className={cn("text-[12.5px]", p.ok ? "text-foreground" : "font-medium")}>{p.txt}</p>
                          {!p.ok && <p className="text-[11.5px] text-muted-foreground">{p.ayuda}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 border-t border-border pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
                    <p className="mb-1 flex items-center gap-1.5 font-semibold text-foreground"><Clock className="h-3.5 w-3.5" /> Lo que Pirwa ya hace solo</p>
                    Contraseñas guardadas cifradas · bloqueo tras 5 intentos · la sesión vence a los 7 días · conexión segura (HTTPS) · cada empresa ve solo sus datos · historial de cambios.
                  </div>
                </Panel>
              </div>
            </div>
          </>
        )}
      </PageBody>
    </AppShell>
  );
}

function Grupo({ icono: Icono, titulo, vacio, children }: { icono: React.ComponentType<{ className?: string }>; titulo: string; vacio: string; children?: React.ReactNode[] }) {
  const n = children?.length ?? 0;
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
        <Icono className="h-3.5 w-3.5" /> {titulo} <span className="tabular-nums">· {n}</span>
      </p>
      {n ? <div className="divide-y divide-border rounded-md border border-border">{children}</div> : <p className="text-[12px] text-muted-foreground">{vacio}</p>}
    </div>
  );
}

function Fila({ nombre, sub, children }: { nombre: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-2">
      <div className="min-w-0">
        <p className="truncate text-[12.5px] font-medium">{nombre}</p>
        <p className="text-[11.5px] text-muted-foreground">{sub}</p>
      </div>
      {children}
    </div>
  );
}
