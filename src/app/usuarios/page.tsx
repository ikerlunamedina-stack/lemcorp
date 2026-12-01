"use client";
// Usuarios y roles (solo ADMIN).
//  - Usuarios: invitar (nombre, correo, rol fijo o a medida, almacén) con contraseña temporal y mensaje de invitación
//    listo para enviar por correo o WhatsApp (o automático si el correo está configurado); cambiar rol, almacén y correo;
//    reenviar acceso (nueva temporal); activar / desactivar.
//  - Roles: roles a medida de la empresa (p. ej. "Analista de logística Perú"): rol base (lo que puede HACER) y pantallas
//    que puede abrir. Nunca dan más poder que su rol base.
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { AvatarIniciales, DataTable, Field, PageBody, PageHeader, Panel, StatusPill, selectCorp, type Columna, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { BASES_ROL_A_MEDIDA, MODULOS, ROL_USUARIO_META, type RolUsuario } from "@/lib/auth-shared";
import { ASUNTO_INVITACION, mensajeInvitacion } from "@/lib/invitacion";
import { cn } from "@/lib/utils";
import { Check, Copy, KeyRound, Loader2, Lock, Mail, MessageCircle, Pencil, Plus, Power, ShieldCheck, Trash2, UserCog, UserPlus, X } from "lucide-react";

interface UsuarioFila {
  id: string; nombre: string; usuario: string; email: string | null; rol: RolUsuario; activo: boolean;
  almacenId: string | null; almacen: { nombre: string } | null; debeCambiarPassword: boolean;
  ultimoAcceso: string | null; bloqueadoHasta: string | null; rolEmpresaId: string | null; rolEmpresa: { nombre: string } | null;
}
interface RolEmpresa { id: string; nombre: string; descripcion: string | null; base: RolUsuario; modulos: string[]; usuarios: number }
interface AlmacenOpt { id: string; nombre: string; obra: string; activo: boolean; tecnico: string | null }
interface Invitacion { nombre: string; usuario: string; email: string | null; password: string; rol: string; nuevo: boolean; correoEnviado: boolean }

/** Roles que trabajan sobre un almacén concreto (el suyo). */
const CON_ALMACEN: RolUsuario[] = ["ALMACENERO", "TECNICO"];
const ROLES = Object.keys(ROL_USUARIO_META) as RolUsuario[];
const TONO_ROL: Record<RolUsuario, Tono> = { ADMIN: "violet", SUPERVISOR: "info", ALMACENERO: "ok", TECNICO: "warn", CONSULTA: "neutral" };
const GRUPOS = [...new Set(MODULOS.map((m) => m.grupo))];
/** El valor del selector de rol: "ADMIN"… para roles fijos y "r:<id>" para roles a medida */
const valorRol = (u: { rol: RolUsuario; rolEmpresaId: string | null }) => (u.rolEmpresaId ? `r:${u.rolEmpresaId}` : u.rol);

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
/** "carlos.mendoza@gmail.com" → "carlos.mendoza" */
const usuarioDeCorreo = (email: string) => email.split("@")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9._-]/g, "").slice(0, 40);

export default function UsuariosPage() {
  const { usuario: yo, cargando } = useAuth();
  const esAdmin = yo?.rol === "ADMIN";
  const [usuarios, setUsuarios] = useState<UsuarioFila[] | null>(null);
  const [roles, setRoles] = useState<RolEmpresa[]>([]);
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [correoConfigurado, setCorreoConfigurado] = useState(false);
  const [invitacion, setInvitacion] = useState<Invitacion | null>(null);
  const [editandoRol, setEditandoRol] = useState<RolEmpresa | "nuevo" | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [u, r, e] = await Promise.all([
        api<{ usuarios: UsuarioFila[]; correoConfigurado: boolean }>("/api/v1/usuarios"),
        api<{ roles: RolEmpresa[] }>("/api/v1/roles"),
        api<{ empresas: { obras: { nombre: string; almacenes: { id: string; nombre: string; activo: boolean; tipo: string; padreId: string | null; persona: { nombre: string } | null }[] }[] }[] }>("/api/v1/estructura"),
      ]);
      setUsuarios(u.usuarios);
      setCorreoConfigurado(u.correoConfigurado);
      setRoles(r.roles);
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
    if (!esAdmin) return;
    const t = setTimeout(() => { void cargar(); }, 0);
    return () => clearTimeout(t);
  }, [esAdmin, cargar]);

  const almacenesActivos = useMemo(() => almacenes.filter((a) => a.activo), [almacenes]);
  const almacenesTecnicos = useMemo(() => almacenesActivos.filter((a) => a.tecnico), [almacenesActivos]);
  const nombreRol = useCallback((v: string) => (v.startsWith("r:") ? roles.find((r) => `r:${r.id}` === v)?.nombre ?? "Rol a medida" : ROL_USUARIO_META[v as RolUsuario]?.label ?? v), [roles]);
  const baseDe = useCallback((v: string): RolUsuario => (v.startsWith("r:") ? roles.find((r) => `r:${r.id}` === v)?.base ?? "CONSULTA" : (v as RolUsuario)), [roles]);

  const actualizar = useCallback(async (body: object) => {
    try {
      await api("/api/v1/usuarios", { method: "PATCH", body: JSON.stringify(body) });
      await cargar();
    } catch (err) {
      avisarError(err);
    }
  }, [cargar]);

  const reenviar = useCallback(async (u: UsuarioFila) => {
    if (!window.confirm(`¿Generar un nuevo acceso para ${u.nombre}? Su contraseña actual dejará de servir.`)) return;
    try {
      const r = await api<{ passwordTemporal: string; correoEnviado: boolean }>("/api/v1/usuarios/reset", { method: "POST", body: JSON.stringify({ id: u.id, enviarCorreo: correoConfigurado }) });
      setInvitacion({ nombre: u.nombre, usuario: u.usuario, email: u.email, password: r.passwordTemporal, rol: nombreRol(valorRol(u)), nuevo: false, correoEnviado: r.correoEnviado });
      await cargar();
    } catch (err) {
      avisarError(err);
    }
  }, [cargar, correoConfigurado, nombreRol]);

  const cambiarCorreo = useCallback((u: UsuarioFila) => {
    const nuevo = window.prompt(`Correo de ${u.nombre} (vacío para quitarlo)`, u.email ?? "");
    if (nuevo === null) return;
    void actualizar({ id: u.id, email: nuevo.trim() || null });
  }, [actualizar]);

  const columnas = useMemo<Columna<UsuarioFila>[]>(() => [
    {
      id: "usuario", header: "Usuario", hideable: false, sortValue: (u) => u.nombre,
      cell: (u) => (
        <div className="flex items-center gap-2.5">
          <AvatarIniciales nombre={u.nombre} className="h-7 w-7 text-[11px]" />
          <div className="min-w-0">
            <p className="truncate font-medium">{u.nombre} {u.id === yo?.id && <span className="text-[11px] font-normal text-muted-foreground">(tú)</span>}</p>
            <p className="truncate text-[11.5px] text-muted-foreground"><span className="font-mono">{u.usuario}</span>{u.email ? ` · ${u.email}` : ""}</p>
          </div>
        </div>
      ),
    },
    {
      id: "rol", header: "Rol", sortValue: (u) => nombreRol(valorRol(u)),
      cell: (u) => (
        <select
          className={cn(selectCorp, "h-8 w-44")}
          value={valorRol(u)}
          disabled={u.id === yo?.id}
          aria-label={`Rol de ${u.nombre}`}
          onChange={(e) => {
            const v = e.target.value;
            if (CON_ALMACEN.includes(baseDe(v)) && !u.almacenId) {
              toast({ title: "Elige primero el almacén", description: baseDe(v) === "TECNICO" ? "Un técnico necesita el almacén de su cuadrilla." : "Este rol trabaja sobre un almacén: asígnaselo primero." });
              return;
            }
            void actualizar(v.startsWith("r:") ? { id: u.id, rolEmpresaId: v.slice(2) } : { id: u.id, rol: v, rolEmpresaId: null });
          }}
        >
          <optgroup label="Roles fijos">{ROLES.map((r) => <option key={r} value={r}>{ROL_USUARIO_META[r].label}</option>)}</optgroup>
          {roles.length > 0 && <optgroup label="Roles de tu empresa">{roles.map((r) => <option key={r.id} value={`r:${r.id}`}>{r.nombre}</option>)}</optgroup>}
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
            {u.activo && u.debeCambiarPassword && <StatusPill tone="warn">Invitación pendiente</StatusPill>}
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
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => cambiarCorreo(u)} title="Cambiar correo"><Mail className="h-3.5 w-3.5" /> Correo</Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => void reenviar(u)} title="Nueva contraseña temporal y mensaje de acceso">
            <KeyRound className="h-3.5 w-3.5" /> Reenviar acceso
          </Button>
          {u.id !== yo?.id && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => void actualizar({ id: u.id, activo: !u.activo })}>
              <Power className="h-3.5 w-3.5" /> {u.activo ? "Desactivar" : "Activar"}
            </Button>
          )}
        </div>
      ),
    },
  ], [yo?.id, roles, almacenesActivos, almacenesTecnicos, actualizar, reenviar, cambiarCorreo, nombreRol, baseDe]);

  return (
    <AppShell>
      <PageBody>
        <PageHeader
          icon={UserCog}
          title="Usuarios y roles"
          description={`Invita a tu equipo, dale un rol y elige qué pantallas puede abrir${yo ? ` en ${yo.empresaNombre}` : ""}`}
          badge={usuarios && <StatusPill tone="neutral">{usuarios.filter((u) => u.activo).length} activos</StatusPill>}
        />

        {cargando ? (
          <EsqueletoLista filas={6} />
        ) : !esAdmin ? (
          <Panel className="max-w-md"><p className="flex items-center gap-2"><Lock className="h-4 w-4 text-muted-foreground" /> Solo un administrador puede gestionar usuarios.</p></Panel>
        ) : (
          <Tabs defaultValue="usuarios">
            <TabsList className="mb-4">
              <TabsTrigger value="usuarios"><UserCog className="h-4 w-4" /> Usuarios</TabsTrigger>
              <TabsTrigger value="roles"><ShieldCheck className="h-4 w-4" /> Roles{roles.length ? ` (${roles.length})` : ""}</TabsTrigger>
            </TabsList>

            <TabsContent value="usuarios">
              <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
                <div className="min-w-0 space-y-4">
                  <InvitarUsuario
                    roles={roles} almacenesActivos={almacenesActivos} almacenesTecnicos={almacenesTecnicos} correoConfigurado={correoConfigurado}
                    nombreRol={nombreRol} baseDe={baseDe}
                    onInvitado={async (i) => { setInvitacion(i); await cargar(); }}
                  />
                  {invitacion && <MensajeInvitacion inv={invitacion} empresa={yo?.empresaNombre ?? ""} onCerrar={() => setInvitacion(null)} />}
                </div>
                <DataTable
                  exportar="usuarios"
                  columns={columnas}
                  rows={usuarios ?? []}
                  loading={usuarios === null}
                  getRowId={(u) => u.id}
                  search={{ placeholder: "Buscar por nombre, usuario o correo…", match: (u, q) => `${u.nombre} ${u.usuario} ${u.email ?? ""}`.toLowerCase().includes(q) }}
                  emptyMessage="Aún no hay usuarios"
                  className="min-w-0 self-start"
                />
              </div>
            </TabsContent>

            <TabsContent value="roles">
              <ListaRoles roles={roles} onNuevo={() => setEditandoRol("nuevo")} onEditar={setEditandoRol} onCambio={cargar} />
            </TabsContent>
          </Tabs>
        )}
      </PageBody>
      {editandoRol && <EditorRol rol={editandoRol === "nuevo" ? null : editandoRol} onCerrar={() => setEditandoRol(null)} onGuardado={async () => { setEditandoRol(null); await cargar(); }} />}
    </AppShell>
  );
}

// ─────────── Invitar usuario ───────────

function InvitarUsuario({ roles, almacenesActivos, almacenesTecnicos, correoConfigurado, nombreRol, baseDe, onInvitado }: {
  roles: RolEmpresa[]; almacenesActivos: AlmacenOpt[]; almacenesTecnicos: AlmacenOpt[]; correoConfigurado: boolean;
  nombreRol: (v: string) => string; baseDe: (v: string) => RolUsuario; onInvitado: (i: Invitacion) => Promise<void>;
}) {
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [login, setLogin] = useState("");
  const [loginTocado, setLoginTocado] = useState(false);
  const [rol, setRol] = useState("ALMACENERO");
  const [almacenId, setAlmacenId] = useState("");
  const [enviarCorreo, setEnviarCorreo] = useState(true);
  const [creando, setCreando] = useState(false);
  const base = baseDe(rol);
  const usuarioFinal = loginTocado ? login : email.includes("@") ? usuarioDeCorreo(email) : login;
  const opcionesAlmacen = base === "TECNICO" ? almacenesTecnicos : almacenesActivos;
  const correoValido = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const falta = !nombre.trim() ? "Escribe el nombre" : !correoValido ? "Correo no válido" : usuarioFinal.length < 3 ? "Escribe el usuario"
    : CON_ALMACEN.includes(base) && !almacenId ? (base === "TECNICO" ? "Elige la cuadrilla del técnico" : "Elige el almacén") : "";
  const rolElegido = rol.startsWith("r:") ? roles.find((r) => `r:${r.id}` === rol) : null;

  const invitar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (falta) return;
    setCreando(true);
    try {
      const r = await api<{ usuario: UsuarioFila; passwordTemporal: string; correoEnviado: boolean }>("/api/v1/usuarios", {
        method: "POST",
        body: JSON.stringify({
          nombre, usuario: usuarioFinal, email: email.trim(), almacenId: CON_ALMACEN.includes(base) ? almacenId : null,
          ...(rol.startsWith("r:") ? { rol: base, rolEmpresaId: rol.slice(2) } : { rol }),
          enviarCorreo: correoConfigurado && enviarCorreo,
        }),
      });
      await onInvitado({ nombre: r.usuario.nombre, usuario: r.usuario.usuario, email: r.usuario.email, password: r.passwordTemporal, rol: nombreRol(rol), nuevo: true, correoEnviado: r.correoEnviado });
      setNombre(""); setEmail(""); setLogin(""); setLoginTocado(false); setAlmacenId("");
    } catch (err) {
      avisarError(err);
    } finally {
      setCreando(false);
    }
  };

  return (
    <Panel title="Invitar usuario">
      <form onSubmit={invitar} className="space-y-3">
        <Field label="Nombre completo"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Carlos Mendoza" /></Field>
        <Field label="Correo" hint="Con él también puede entrar. Opcional para técnicos.">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="carlos.mendoza@empresa.com" autoCapitalize="none" inputMode="email" />
        </Field>
        <Field label="Usuario para entrar">
          <Input value={usuarioFinal} onChange={(e) => { setLoginTocado(true); setLogin(e.target.value.toLowerCase().replace(/\s+/g, "")); }} placeholder="ej.: carlos.mendoza" autoCapitalize="none" className="font-mono" />
        </Field>
        <Field label="Rol" hint={rolElegido ? `${ROL_USUARIO_META[rolElegido.base].label} · ${rolElegido.modulos.length} pantalla${rolElegido.modulos.length === 1 ? "" : "s"}` : ROL_USUARIO_META[base]?.desc}>
          <select className={selectCorp} value={rol} onChange={(e) => { setRol(e.target.value); setAlmacenId(""); }}>
            <optgroup label="Roles fijos">{ROLES.map((r) => <option key={r} value={r}>{ROL_USUARIO_META[r].label}</option>)}</optgroup>
            {roles.length > 0 && <optgroup label="Roles de tu empresa">{roles.map((r) => <option key={r.id} value={`r:${r.id}`}>{r.nombre}</option>)}</optgroup>}
          </select>
        </Field>
        {CON_ALMACEN.includes(base) && (
          <Field
            label={base === "TECNICO" ? "Cuadrilla (almacén del técnico)" : "Almacén asignado"}
            hint={opcionesAlmacen.length === 0 ? (base === "TECNICO" ? "Primero crea el almacén del técnico en «Proyectos y almacenes» → Técnicos." : "Primero crea un almacén en «Proyectos y almacenes».") : undefined}
          >
            <select
              className={selectCorp}
              value={almacenId}
              onChange={(e) => {
                setAlmacenId(e.target.value);
                const t = opcionesAlmacen.find((a) => a.id === e.target.value);
                if (base === "TECNICO" && t?.tecnico && !nombre.trim()) setNombre(t.tecnico);
              }}
            >
              <option value="">— Elegir —</option>
              {opcionesAlmacen.map((a) => <option key={a.id} value={a.id}>{base === "TECNICO" ? a.tecnico : `${a.obra} · ${a.nombre}`}</option>)}
            </select>
          </Field>
        )}
        {correoConfigurado && email.trim() && (
          <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
            <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={enviarCorreo} onChange={(e) => setEnviarCorreo(e.target.checked)} />
            Enviar la invitación a su correo
          </label>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="text-[12px] text-muted-foreground">{falta || "Se crea con una contraseña temporal."}</span>
          <Button type="submit" size="sm" disabled={!!falta || creando}>
            {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Invitar
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/** Invitación lista: la contraseña temporal (una sola vez) y el mensaje para enviarlo por correo o WhatsApp. */
function MensajeInvitacion({ inv, empresa, onCerrar }: { inv: Invitacion; empresa: string; onCerrar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const texto = mensajeInvitacion({ nombre: inv.nombre, empresa, usuario: inv.usuario, email: inv.email, password: inv.password, url: window.location.origin, rol: inv.rol, nuevo: inv.nuevo });
  const mailto = inv.email ? `mailto:${encodeURIComponent(inv.email)}?subject=${encodeURIComponent(ASUNTO_INVITACION)}&body=${encodeURIComponent(texto)}` : null;
  return (
    <section role="status" className="rounded-lg border border-warn/40 bg-warn/10 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">{inv.nuevo ? "Invitación lista" : "Nuevo acceso listo"} · {inv.nombre}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {inv.correoEnviado ? `Ya se envió a ${inv.email}. ` : ""}La contraseña temporal solo se muestra ahora; al entrar deberá cambiarla.
          </p>
        </div>
        <button type="button" onClick={onCerrar} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>
      <p className="mt-2 text-[12px]"><span className="text-muted-foreground">Usuario:</span> <span className="font-mono font-semibold">{inv.usuario}</span> · <span className="text-muted-foreground">Contraseña:</span> <span className="font-mono font-semibold tracking-wider">{inv.password}</span></p>
      <Textarea readOnly rows={7} value={texto} className="mt-2 text-[12.5px]" onFocus={(e) => e.target.select()} />
      <div className="mt-2 flex flex-wrap gap-2">
        {mailto && <Button asChild size="sm"><a href={mailto}><Mail className="h-4 w-4" /> Enviar por correo</a></Button>}
        <Button asChild size="sm" variant="outline"><a href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a></Button>
        <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }); }}>
          {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? "Copiado" : "Copiar"}
        </Button>
      </div>
    </section>
  );
}

// ─────────── Roles a medida ───────────

function ListaRoles({ roles, onNuevo, onEditar, onCambio }: { roles: RolEmpresa[]; onNuevo: () => void; onEditar: (r: RolEmpresa) => void; onCambio: () => Promise<void> }) {
  const borrar = async (r: RolEmpresa) => {
    if (!window.confirm(`¿Borrar el rol «${r.nombre}»?`)) return;
    try { await api(`/api/v1/roles?id=${r.id}`, { method: "DELETE" }); toast({ title: "Rol borrado", description: r.nombre }); await onCambio(); } catch (e) { avisarError(e); }
  };
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12.5px] text-muted-foreground">Crea roles con el nombre que usa tu empresa y elige qué pantallas pueden abrir.</p>
          <Button size="sm" onClick={onNuevo}><Plus className="h-4 w-4" /> Nuevo rol</Button>
        </div>
        {roles.length === 0 ? (
          <button type="button" onClick={onNuevo} className="w-full rounded-lg border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground hover:bg-accent/40">
            Todavía no hay roles a medida. Por ejemplo: <span className="font-medium text-foreground">«Analista de logística Perú»</span> que solo abre Recepciones, Transferencias y Stock.
          </button>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {roles.map((r) => (
              <li key={r.id} className="flex flex-col rounded-lg border border-border bg-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold">{r.nombre}</p>
                    <p className="text-[12px] text-muted-foreground">Base: {ROL_USUARIO_META[r.base].label} · {r.usuarios} usuario{r.usuarios === 1 ? "" : "s"}</p>
                  </div>
                  <StatusPill tone={TONO_ROL[r.base]}>{r.modulos.length} pantalla{r.modulos.length === 1 ? "" : "s"}</StatusPill>
                </div>
                {r.descripcion && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{r.descripcion}</p>}
                <div className="mt-2 flex flex-wrap gap-1">
                  {r.modulos.map((m) => <span key={m} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{MODULOS.find((x) => x.id === m)?.label ?? m}</span>)}
                </div>
                <div className="mt-3 flex gap-1 border-t border-border pt-2">
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => onEditar(r)}><Pencil className="h-3.5 w-3.5" /> Editar</Button>
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px] text-destructive" onClick={() => void borrar(r)}><Trash2 className="h-3.5 w-3.5" /> Borrar</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Panel title="Roles fijos">
        <ul className="space-y-2.5">
          {ROLES.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <StatusPill tone={TONO_ROL[r]} className="mt-px w-[92px] shrink-0 justify-center">{ROL_USUARIO_META[r].label}</StatusPill>
              <span className="text-[12px] text-muted-foreground">{ROL_USUARIO_META[r].desc}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 border-t border-border pt-3 text-[12px] text-muted-foreground">Un rol a medida hace lo mismo que su rol base, pero solo en las pantallas elegidas.</p>
      </Panel>
    </div>
  );
}

function EditorRol({ rol, onCerrar, onGuardado }: { rol: RolEmpresa | null; onCerrar: () => void; onGuardado: () => Promise<void> }) {
  const [nombre, setNombre] = useState(rol?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(rol?.descripcion ?? "");
  const [base, setBase] = useState<RolUsuario>(rol?.base ?? "SUPERVISOR");
  const [modulos, setModulos] = useState<string[]>(rol?.modulos ?? ["inicio"]);
  const [guardando, setGuardando] = useState(false);
  const listo = nombre.trim().length >= 2 && modulos.length > 0;
  const alternar = (id: string) => setModulos((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const grupoCompleto = (g: string) => MODULOS.filter((m) => m.grupo === g).every((m) => modulos.includes(m.id));
  const alternarGrupo = (g: string) => {
    const ids = MODULOS.filter((m) => m.grupo === g).map((m) => m.id);
    setModulos((m) => (grupoCompleto(g) ? m.filter((x) => !ids.includes(x)) : [...new Set([...m, ...ids])]));
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      const cuerpo = { nombre, descripcion: descripcion || null, base, modulos };
      if (rol) await api("/api/v1/roles", { method: "PATCH", body: JSON.stringify({ id: rol.id, ...cuerpo }) });
      else await api("/api/v1/roles", { method: "POST", body: JSON.stringify(cuerpo) });
      toast({ title: rol ? "Rol actualizado" : "Rol creado", description: nombre.trim() });
      await onGuardado();
    } catch (e) { avisarError(e); } finally { setGuardando(false); }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !guardando && onCerrar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{rol ? "Editar rol" : "Nuevo rol"}</DialogTitle>
          <DialogDescription>Ponle el nombre que usa tu empresa, elige qué puede hacer (rol base) y qué pantallas puede abrir.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre del rol"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Analista de logística Perú" maxLength={60} autoFocus /></Field>
            <Field label="Puede…" hint={ROL_USUARIO_META[base].desc}>
              <select className={selectCorp} value={base} onChange={(e) => setBase(e.target.value as RolUsuario)}>
                {BASES_ROL_A_MEDIDA.map((b) => <option key={b} value={b}>{b === "CONSULTA" ? "Solo ver (Consulta)" : b === "ALMACENERO" ? "Operar su almacén (Almacenero)" : "Operar y aprobar (Logística)"}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Descripción (opcional)"><Input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="Ej.: Revisa recepciones y transferencias de la zona Perú" maxLength={200} /></Field>
          <div>
            <p className="mb-2 text-[11.5px] font-medium text-muted-foreground">Pantallas que puede abrir · {modulos.length}</p>
            <div className="space-y-3">
              {GRUPOS.map((g) => (
                <div key={g} className="rounded-lg border border-border p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{g}</p>
                    <button type="button" onClick={() => alternarGrupo(g)} className="text-[12px] font-medium text-primary hover:underline">{grupoCompleto(g) ? "Ninguna" : "Todas"}</button>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {MODULOS.filter((m) => m.grupo === g).map((m) => (
                      <label key={m.id} className={cn("flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors", modulos.includes(m.id) ? "bg-primary/10" : "hover:bg-accent/50")}>
                        <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={modulos.includes(m.id)} onChange={() => alternar(m.id)} />
                        {m.label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" disabled={guardando} onClick={onCerrar}>Cancelar</Button>
          <Button size="sm" disabled={!listo || guardando} onClick={guardar}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} {rol ? "Guardar cambios" : "Crear rol"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
