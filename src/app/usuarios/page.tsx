"use client";
// Gestión de usuarios (solo ADMIN): crear, asignar rol y almacén, activar/desactivar
// y restablecer contraseña. Las contraseñas temporales se muestran UNA sola vez.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { AvatarIniciales, DataTable, Field, PageBody, PageHeader, Panel, StatusPill, selectCorp, type Columna, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { ROL_USUARIO_META, type RolUsuario } from "@/lib/auth-shared";
import { cn } from "@/lib/utils";
import { Check, Copy, KeyRound, Loader2, Lock, Plus, Power, ShieldAlert, UserCog, X } from "lucide-react";

interface UsuarioFila {
  id: string; nombre: string; usuario: string; email: string | null; rol: RolUsuario; activo: boolean;
  almacenId: string | null; almacen: { nombre: string } | null; debeCambiarPassword: boolean;
  ultimoAcceso: string | null; bloqueadoHasta: string | null;
}
interface AlmacenOpt { id: string; nombre: string; obra: string; activo: boolean; tecnico: string | null }
/** Roles que trabajan sobre un almacén concreto (el suyo). */
const CON_ALMACEN: RolUsuario[] = ["ALMACENERO", "TECNICO"];

const ROLES = Object.keys(ROL_USUARIO_META) as RolUsuario[];
const TONO_ROL: Record<RolUsuario, Tono> = { ADMIN: "violet", SUPERVISOR: "info", ALMACENERO: "ok", TECNICO: "warn", CONSULTA: "neutral" };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisarError = (e: unknown) =>
  toast({ title: "No se pudo completar", description: e instanceof Error ? e.message : String(e), variant: "destructive" });

function fechaCorta(iso: string | null) {
  if (!iso) return "Nunca";
  return new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Aviso con la contraseña temporal (se muestra una única vez). */
function PasswordTemporal({ usuario, password, onCerrar }: { usuario: string; password: string; onCerrar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div role="status" className="rounded-lg border border-warn/40 bg-warn/10 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold"><ShieldAlert className="h-4 w-4 text-warn" /> Contraseña temporal de «{usuario}»</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">Entrégasela a la persona. Solo se muestra ahora; al entrar deberá cambiarla.</p>
        </div>
        <button type="button" onClick={onCerrar} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <code className="rounded-md border border-border bg-background px-3 py-1.5 font-mono text-[15px] tracking-wider">{password}</code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={async () => { try { await navigator.clipboard.writeText(password); setCopiado(true); } catch { /* sin portapapeles */ } }}
        >
          {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? "Copiada" : "Copiar"}
        </Button>
      </div>
    </div>
  );
}

export default function UsuariosPage() {
  const { usuario: yo, cargando } = useAuth();
  const [usuarios, setUsuarios] = useState<UsuarioFila[] | null>(null);
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [temporal, setTemporal] = useState<{ usuario: string; password: string } | null>(null);

  const [nombre, setNombre] = useState("");
  const [login, setLogin] = useState("");
  const [rol, setRol] = useState<RolUsuario>("ALMACENERO");
  const [almacenId, setAlmacenId] = useState("");
  const [creando, setCreando] = useState(false);

  const esAdmin = yo?.rol === "ADMIN";

  const cargar = useCallback(async () => {
    try {
      const [u, e] = await Promise.all([
        api<{ usuarios: UsuarioFila[] }>("/api/v1/usuarios"),
        api<{ empresas: { obras: { nombre: string; almacenes: { id: string; nombre: string; activo: boolean; tipo: string; padreId: string | null; persona: { nombre: string } | null }[] }[] }[] }>("/api/v1/estructura"),
      ]);
      setUsuarios(u.usuarios);
      setAlmacenes((e.empresas[0]?.obras ?? []).flatMap((o) => o.almacenes.map((a) => ({
        id: a.id, nombre: a.nombre, obra: o.nombre, activo: a.activo,
        tecnico: a.persona?.nombre ?? (a.padreId || a.tipo === "CONTRATISTA" ? a.nombre : null),
      }))));
    } catch (err) {
      avisarError(err);
      setUsuarios([]);
    }
  }, []);

  useEffect(() => {
    if (esAdmin) void cargar();
  }, [esAdmin, cargar]);

  const almacenesActivos = useMemo(() => almacenes.filter((a) => a.activo), [almacenes]);
  const almacenesTecnicos = useMemo(() => almacenesActivos.filter((a) => a.tecnico), [almacenesActivos]);
  const opcionesAlmacen = rol === "TECNICO" ? almacenesTecnicos : almacenesActivos;
  const falta = !nombre.trim() ? "Escribe el nombre" : !login.trim() ? "Escribe el usuario"
    : CON_ALMACEN.includes(rol) && !almacenId ? (rol === "TECNICO" ? "Elige la cuadrilla del técnico" : "Elige el almacén") : "";

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (falta) return;
    setCreando(true);
    try {
      const r = await api<{ usuario: UsuarioFila; passwordTemporal: string }>("/api/v1/usuarios", {
        method: "POST",
        body: JSON.stringify({ nombre, usuario: login, rol, almacenId: CON_ALMACEN.includes(rol) ? almacenId : null }),
      });
      setTemporal({ usuario: r.usuario.usuario, password: r.passwordTemporal });
      setNombre(""); setLogin(""); setAlmacenId("");
      await cargar();
    } catch (err) {
      avisarError(err);
    } finally {
      setCreando(false);
    }
  };

  const actualizar = useCallback(async (body: object) => {
    try {
      await api("/api/v1/usuarios", { method: "PATCH", body: JSON.stringify(body) });
      await cargar();
    } catch (err) {
      avisarError(err);
    }
  }, [cargar]);

  const restablecer = useCallback(async (u: UsuarioFila) => {
    try {
      const r = await api<{ passwordTemporal: string }>("/api/v1/usuarios/reset", { method: "POST", body: JSON.stringify({ id: u.id }) });
      setTemporal({ usuario: u.usuario, password: r.passwordTemporal });
      await cargar();
    } catch (err) {
      avisarError(err);
    }
  }, [cargar]);

  const columnas = useMemo<Columna<UsuarioFila>[]>(() => [
    {
      id: "usuario", header: "Usuario", hideable: false, sortValue: (u) => u.nombre,
      cell: (u) => (
        <div className="flex items-center gap-2.5">
          <AvatarIniciales nombre={u.nombre} className="h-7 w-7 text-[11px]" />
          <div className="min-w-0">
            <p className="truncate font-medium">{u.nombre} {u.id === yo?.id && <span className="text-[11px] font-normal text-muted-foreground">(tú)</span>}</p>
            <p className="truncate font-mono text-[11.5px] text-muted-foreground">{u.usuario}</p>
          </div>
        </div>
      ),
    },
    {
      id: "rol", header: "Rol", sortValue: (u) => u.rol,
      cell: (u) => (
        <select
          className={cn(selectCorp, "h-8 w-36")}
          value={u.rol}
          disabled={u.id === yo?.id}
          aria-label={`Rol de ${u.nombre}`}
          onChange={(e) => {
            const nuevo = e.target.value as RolUsuario;
            if (CON_ALMACEN.includes(nuevo) && !u.almacenId) {
              toast({ title: "Elige primero el almacén", description: nuevo === "TECNICO" ? "Un técnico necesita el almacén de su cuadrilla." : "Un almacenero necesita un almacén asignado." });
              return;
            }
            void actualizar({ id: u.id, rol: nuevo });
          }}
        >
          {ROLES.map((r) => <option key={r} value={r}>{ROL_USUARIO_META[r].label}</option>)}
        </select>
      ),
    },
    {
      id: "almacen", header: "Almacén", sortValue: (u) => u.almacen?.nombre ?? "",
      cell: (u) => (
        <select
          className={cn(selectCorp, "h-8 w-52")}
          value={u.almacenId ?? ""}
          aria-label={`Almacén de ${u.nombre}`}
          onChange={(e) => void actualizar({ id: u.id, almacenId: e.target.value || null })}
        >
          <option value="">{CON_ALMACEN.includes(u.rol) ? "— Elegir —" : "Todos (según rol)"}</option>
          {(u.rol === "TECNICO" ? almacenesTecnicos : almacenesActivos).map((a) => <option key={a.id} value={a.id}>{a.tecnico ?? a.nombre}</option>)}
        </select>
      ),
    },
    {
      id: "estado", header: "Estado", sortValue: (u) => (u.activo ? 0 : 1),
      cell: (u) => {
        const bloqueado = u.bloqueadoHasta && new Date(u.bloqueadoHasta) > new Date();
        return (
          <div className="flex flex-wrap gap-1">
            {!u.activo ? <StatusPill tone="neutral">Inactivo</StatusPill> : bloqueado ? <StatusPill tone="danger">Bloqueado</StatusPill> : <StatusPill tone="ok" dot>Activo</StatusPill>}
            {u.activo && u.debeCambiarPassword && <StatusPill tone="warn">Clave temporal</StatusPill>}
          </div>
        );
      },
    },
    { id: "nivel", header: "Nivel", sortValue: (u) => u.rol, hidden: true, cell: (u) => <StatusPill tone={TONO_ROL[u.rol]}>{ROL_USUARIO_META[u.rol].label}</StatusPill> },
    { id: "acceso", header: "Último acceso", sortValue: (u) => u.ultimoAcceso ?? "", cell: (u) => <span className="text-[12px] text-muted-foreground">{fechaCorta(u.ultimoAcceso)}</span> },
    {
      id: "acciones", header: "", hideable: false, align: "right",
      cell: (u) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => void restablecer(u)} title="Generar nueva contraseña temporal">
            <KeyRound className="h-3.5 w-3.5" /> Restablecer
          </Button>
          {u.id !== yo?.id && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => void actualizar({ id: u.id, activo: !u.activo })}>
              <Power className="h-3.5 w-3.5" /> {u.activo ? "Desactivar" : "Activar"}
            </Button>
          )}
        </div>
      ),
    },
  ], [yo?.id, almacenesActivos, almacenesTecnicos, actualizar, restablecer]);

  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={UserCog}
          title="Usuarios y roles"
          description={`Quién puede entrar al sistema y qué puede hacer${yo ? ` en ${yo.empresaNombre}` : ""}`}
          badge={usuarios && <StatusPill tone="neutral">{usuarios.filter((u) => u.activo).length} activos</StatusPill>}
        />

        {cargando ? (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>
        ) : !esAdmin ? (
          <Panel className="max-w-md"><p className="flex items-center gap-2"><Lock className="h-4 w-4 text-muted-foreground" /> Solo un administrador puede gestionar usuarios.</p></Panel>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
            <div className="space-y-4">
              <Panel title="Nuevo usuario">
                <form onSubmit={crear} className="space-y-3">
                  <Field label="Nombre completo"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Carlos Mendoza" /></Field>
                  <Field label="Usuario para entrar">
                    <Input value={login} onChange={(e) => setLogin(e.target.value.toLowerCase().replace(/\s+/g, ""))} placeholder="ej: carlos.mendoza" autoCapitalize="none" />
                  </Field>
                  <Field label="Rol" hint={ROL_USUARIO_META[rol].desc}>
                    <select className={selectCorp} value={rol} onChange={(e) => { setRol(e.target.value as RolUsuario); setAlmacenId(""); }}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROL_USUARIO_META[r].label}</option>)}
                    </select>
                  </Field>
                  {CON_ALMACEN.includes(rol) && (
                    <Field
                      label={rol === "TECNICO" ? "Cuadrilla (almacén del técnico)" : "Almacén asignado"}
                      hint={opcionesAlmacen.length === 0 ? (rol === "TECNICO" ? "Primero crea el almacén del técnico en «Proyectos y almacenes» → Técnicos." : "Primero crea un almacén en «Proyectos y almacenes».") : undefined}
                    >
                      <select
                        className={selectCorp}
                        value={almacenId}
                        onChange={(e) => {
                          setAlmacenId(e.target.value);
                          const t = opcionesAlmacen.find((a) => a.id === e.target.value);
                          if (rol === "TECNICO" && t?.tecnico && !nombre.trim()) setNombre(t.tecnico);
                        }}
                      >
                        <option value="">— Elegir —</option>
                        {opcionesAlmacen.map((a) => <option key={a.id} value={a.id}>{rol === "TECNICO" ? a.tecnico : `${a.obra} · ${a.nombre}`}</option>)}
                      </select>
                    </Field>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                    <span className="text-[12px] text-muted-foreground">{falta || "Se generará una contraseña temporal."}</span>
                    <Button type="submit" size="sm" disabled={!!falta || creando}>
                      {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Crear
                    </Button>
                  </div>
                </form>
              </Panel>

              {temporal && <PasswordTemporal usuario={temporal.usuario} password={temporal.password} onCerrar={() => setTemporal(null)} />}

              <Panel title="Permisos por rol">
                <ul className="space-y-2.5">
                  {ROLES.map((r) => (
                    <li key={r} className="flex items-start gap-2">
                      <StatusPill tone={TONO_ROL[r]} className="mt-px w-[92px] justify-center">{ROL_USUARIO_META[r].label}</StatusPill>
                      <span className="text-[12px] text-muted-foreground">{ROL_USUARIO_META[r].desc}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>

            <DataTable
              columns={columnas}
              rows={usuarios ?? []}
              loading={usuarios === null}
              getRowId={(u) => u.id}
              search={{ placeholder: "Buscar por nombre o usuario…", match: (u, q) => `${u.nombre} ${u.usuario}`.toLowerCase().includes(q) }}
              emptyMessage="Aún no hay usuarios"
              className="self-start"
            />
          </div>
        )}
      </PageBody>
    </AppShell>
  );
}
