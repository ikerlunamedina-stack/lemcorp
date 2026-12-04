"use client";
// Empresas clientes (solo el dueño de Pirwa): las contratas que usan Pirwa, cómo la están usando,
// alta completa de una nueva (empresa, proyecto, zonas y su administrador), nuevo acceso para su
// administrador y suspender / reactivar.
import { useState, type ReactNode } from "react";
import { Check, Copy, KeyRound, Loader2, MoreHorizontal, Plus, Power } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { DataTable, Field, PageBody, StatusPill, type Columna } from "@/components/lem/corp";
import { PrepararPersonal } from "@/components/lem/preparar-personal";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { fechaDoc } from "@/lib/documentos-meta";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { nombresUnicos } from "@/lib/normalizar";

interface Empresa {
  id: string; nombre: string; ruc: string | null; activo: boolean; createdAt: string; duena: boolean;
  usuarios: number; almacenes: number; tecnicos: number; productos: number; documentos: number; sotLiquidadas: number; ultimoAcceso: string | null;
}
/** Acceso del administrador de una empresa (la contraseña temporal llega una sola vez) */
interface Acceso { empresa: { nombre: string }; admin: { nombre: string; usuario: string }; passwordTemporal: string }
interface Creada extends Acceso { zonas: { nombre: string }[] }

const n = (x: number) => x.toLocaleString("es-PE");
const URL_EMPRESAS = "/api/v1/plataforma/empresas";

async function cambiar<T>(cuerpo: unknown): Promise<T> {
  const r = await fetch(URL_EMPRESAS, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j as T;
}

export default function PlataformaPage() {
  const { usuario } = useAuth();
  const { datos, error, cargando, recargar } = useDatos<{ ok: boolean; error?: string; empresas: Empresa[] }>(usuario?.esPlataforma ? URL_EMPRESAS : null);
  const [alta, setAlta] = useState(false);
  const [acceso, setAcceso] = useState<Acceso | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const refrescar = () => { olvidarDatos("/api/v1/plataforma"); recargar(); };

  const conEspera = async (e: Empresa, fn: () => Promise<void>) => {
    setCambiando(e.id);
    try {
      await fn();
    } catch (err) {
      toast({ title: "No se pudo", description: String((err as Error)?.message ?? err), variant: "destructive" });
    } finally {
      setCambiando(null);
    }
  };

  const cambiarEstado = (e: Empresa) => {
    if (!window.confirm(e.activo ? `¿Suspender «${e.nombre}»? Sus usuarios dejarán de poder entrar hasta que la reactives.` : `¿Reactivar «${e.nombre}»?`)) return;
    void conEspera(e, async () => {
      await cambiar({ id: e.id, activo: !e.activo });
      toast({ title: e.activo ? "Empresa suspendida" : "Empresa reactivada", description: e.nombre });
      refrescar();
    });
  };

  const nuevoAcceso = (e: Empresa) => {
    if (!window.confirm(`¿Generar una nueva contraseña temporal para el administrador de «${e.nombre}»? La anterior dejará de servir y se cerrarán sus sesiones.`)) return;
    void conEspera(e, async () => setAcceso(await cambiar<Acceso>({ id: e.id, accion: "nuevo_acceso" })));
  };

  const columnas: Columna<Empresa>[] = [
    {
      id: "emp", header: "Empresa", hideable: false, sortValue: (e) => e.nombre,
      cell: (e) => <span className="block min-w-0"><span className="block truncate font-medium">{e.nombre}</span><span className="block text-[11px] text-muted-foreground">{e.ruc ? `RUC ${e.ruc}` : "Sin RUC"}{e.duena ? " · tu empresa" : ""}</span></span>,
    },
    { id: "est", header: "Estado", sortValue: (e) => (e.activo ? 0 : 1), cell: (e) => (e.activo ? <StatusPill tone="ok" dot>Activa</StatusPill> : <StatusPill tone="danger">Suspendida</StatusPill>) },
    { id: "usu", header: "Usuarios", align: "right", sortValue: (e) => e.usuarios, cell: (e) => <span className="tabular-nums">{n(e.usuarios)}</span> },
    { id: "tec", header: "Técnicos", align: "right", sortValue: (e) => e.tecnicos, cell: (e) => <span className="tabular-nums">{n(e.tecnicos)}</span> },
    { id: "prod", header: "Productos", align: "right", sortValue: (e) => e.productos, cell: (e) => <span className="tabular-nums">{n(e.productos)}</span>, hidden: true },
    { id: "doc", header: "Documentos", align: "right", sortValue: (e) => e.documentos, cell: (e) => <span className="tabular-nums">{n(e.documentos)}</span> },
    { id: "sot", header: "SOT liquidadas", align: "right", sortValue: (e) => e.sotLiquidadas, cell: (e) => <span className="tabular-nums">{n(e.sotLiquidadas)}</span> },
    { id: "acc", header: "Último acceso", sortValue: (e) => e.ultimoAcceso ?? "", cell: (e) => <span className="tabular-nums text-muted-foreground">{e.ultimoAcceso ? fechaDoc(e.ultimoAcceso) : "Nunca"}</span> },
    { id: "alta", header: "Alta", sortValue: (e) => e.createdAt, cell: (e) => <span className="tabular-nums text-muted-foreground">{fechaDoc(e.createdAt)}</span>, hidden: true },
    {
      id: "acciones", header: "", hideable: false, align: "right",
      cell: (e) => e.duena ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Acciones de ${e.nombre}`} disabled={cambiando === e.id}>
              {cambiando === e.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuItem onSelect={() => nuevoAcceso(e)}><KeyRound /> Nuevo acceso del administrador</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => cambiarEstado(e)} className={e.activo ? "text-destructive focus:text-destructive" : undefined}>
              <Power /> {e.activo ? "Suspender empresa" : "Reactivar empresa"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <AppShell>
      <PageBody>
        {usuario && !usuario.esPlataforma ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">Esta pantalla es solo para el dueño de Pirwa.</p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Plataforma Pirwa</p>
                <h1 className="text-[18px] font-bold tracking-tight">Empresas clientes</h1>
                <p className="text-[12px] text-muted-foreground">Las contratas que usan Pirwa. Da de alta una nueva y entrégale su acceso; cada empresa solo ve lo suyo.</p>
              </div>
              <Button size="sm" onClick={() => setAlta(true)}><Plus className="h-4 w-4" /> Nueva empresa</Button>
            </div>
            <PrepararPersonal />
            {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
            <DataTable
              exportar="empresas-clientes"
              columns={columnas} rows={datos?.empresas ?? []} getRowId={(e) => e.id} loading={cargando}
              defaultSort={{ id: "acc", dir: "desc" }} dense emptyMessage="Todavía no hay empresas."
              search={{ placeholder: "Buscar empresa o RUC…", match: (e, q) => `${e.nombre} ${e.ruc ?? ""}`.toLowerCase().includes(q) }}
            />
          </>
        )}
      </PageBody>
      {alta && <DialogoAlta onCerrar={() => setAlta(false)} onCreada={refrescar} />}
      {acceso && <DialogoAcceso acceso={acceso} onCerrar={() => setAcceso(null)} />}
    </AppShell>
  );
}

const origen = () => (typeof window !== "undefined" ? window.location.origin : "");

/** Mensaje listo para enviar por WhatsApp o correo (bienvenida al crear la empresa, o nuevo acceso) */
function mensajeAcceso(a: Acceso, bienvenida: boolean) {
  const datos = `Entra a: ${origen()}/login\nUsuario: ${a.admin.usuario}\nContraseña temporal: ${a.passwordTemporal}`;
  return bienvenida
    ? `Bienvenido a Pirwa, ${a.admin.nombre}.\n\nYa está lista la cuenta de ${a.empresa.nombre}.\n${datos}\n\nAl entrar te pedirá cambiar la contraseña. Luego sigue los «Primeros pasos» para cargar tus productos, técnicos y operador.`
    : `Hola, ${a.admin.nombre}. Este es tu nuevo acceso a Pirwa (${a.empresa.nombre}).\n${datos}\n\nAl entrar te pedirá cambiarla. La contraseña anterior ya no sirve.`;
}

function Credenciales({ acceso, mensaje, extra }: { acceso: Acceso; mensaje: string; extra?: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <dl className="grid grid-cols-2 gap-3 rounded-md border border-border bg-muted/30 p-3 text-[12.5px]">
        <div><dt className="text-muted-foreground">Usuario</dt><dd className="font-mono font-semibold">{acceso.admin.usuario}</dd></div>
        <div><dt className="text-muted-foreground">Contraseña temporal</dt><dd className="font-mono font-semibold">{acceso.passwordTemporal}</dd></div>
        {extra}
      </dl>
      <Field label="Mensaje para enviarlo por WhatsApp o correo">
        <Textarea readOnly rows={8} value={mensaje} className="text-[12.5px]" onFocus={(e) => e.target.select()} />
      </Field>
    </div>
  );
}

function BotonCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); }); }}>
      {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? "Copiado" : "Copiar mensaje"}
    </Button>
  );
}

function DialogoAcceso({ acceso, onCerrar }: { acceso: Acceso; onCerrar: () => void }) {
  const mensaje = mensajeAcceso(acceso, false);
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo acceso</DialogTitle>
          <DialogDescription>Entrégale este acceso a {acceso.admin.nombre} ({acceso.empresa.nombre}). La contraseña solo se muestra ahora.</DialogDescription>
        </DialogHeader>
        <Credenciales acceso={acceso} mensaje={mensaje} />
        <DialogFooter className="gap-2 sm:gap-2">
          <BotonCopiar texto={mensaje} />
          <Button size="sm" onClick={onCerrar}>Listo</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Sugerencia de usuario a partir del nombre de la empresa: "Redes del Sur SAC" → "admin.redesdelsur" */
const sugerirUsuario = (empresa: string) =>
  `admin.${empresa.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\b(s\.?a\.?c?|e\.?i\.?r\.?l|s\.?r\.?l)\b/g, "").replace(/[^a-z0-9]/g, "").slice(0, 28)}`;

function DialogoAlta({ onCerrar, onCreada }: { onCerrar: () => void; onCreada: () => void }) {
  const [empresa, setEmpresa] = useState("");
  const [ruc, setRuc] = useState("");
  const [proyecto, setProyecto] = useState("Proyecto principal");
  const [zonas, setZonas] = useState("Almacén principal");
  const [nombre, setNombre] = useState("");
  const [usuario, setUsuario] = useState("");
  const [usuarioTocado, setUsuarioTocado] = useState(false);
  const [email, setEmail] = useState("");
  const [creando, setCreando] = useState(false);
  const [creada, setCreada] = useState<Creada | null>(null);
  const usuarioFinal = usuarioTocado ? usuario : empresa.trim() ? sugerirUsuario(empresa) : "";
  const listaZonas = nombresUnicos(zonas.split("\n"));
  const listo = empresa.trim().length >= 2 && nombre.trim().length >= 2 && usuarioFinal.length >= 3 && listaZonas.length > 0 && listaZonas.length <= 30 && (!ruc || ruc.replace(/\D/g, "").length === 11);

  const crear = async () => {
    setCreando(true);
    try {
      const r = await fetch(URL_EMPRESAS, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ empresa: { nombre: empresa, ruc: ruc || undefined }, proyecto, zonas: listaZonas, admin: { nombre, usuario: usuarioFinal, email: email || undefined } }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      setCreada(j);
      onCreada();
    } catch (e) {
      toast({ title: "No se pudo crear la empresa", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setCreando(false);
    }
  };

  const mensaje = creada ? mensajeAcceso(creada, true) : "";

  return (
    <Dialog open onOpenChange={(v) => !v && !creando && onCerrar()}>
      <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{creada ? "Empresa creada" : "Nueva empresa cliente"}</DialogTitle>
          <DialogDescription>
            {creada ? "Entrégale este acceso al administrador. La contraseña solo se muestra ahora." : "Se crea la empresa con su proyecto, sus almacenes de zona y su administrador. Lo demás lo carga ella con los Primeros pasos."}
          </DialogDescription>
        </DialogHeader>

        {creada ? (
          <Credenciales
            acceso={creada}
            mensaje={mensaje}
            extra={<div className="col-span-2"><dt className="text-muted-foreground">Almacenes de zona</dt><dd>{creada.zonas.map((z) => z.nombre).join(", ")}</dd></div>}
          />
        ) : (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            <div className="grid grid-cols-3 gap-3">
              <Field label="Nombre de la empresa *" className="col-span-2"><Input value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Ej.: Redes del Sur SAC" className="h-9" autoFocus /></Field>
              <Field label="RUC"><Input value={ruc} onChange={(e) => setRuc(e.target.value.replace(/\D/g, "").slice(0, 11))} inputMode="numeric" placeholder="11 dígitos" className="h-9 font-mono" /></Field>
            </div>
            <Field label="Primer proyecto"><Input value={proyecto} onChange={(e) => setProyecto(e.target.value)} placeholder="Ej.: Claro Altas Lima" className="h-9" /></Field>
            <Field label="Almacenes de zona (uno por línea) *" hint={listaZonas.length > 30 ? "Máximo 30 al crear la empresa; el resto se agrega después." : "Los técnicos se reparten entre estos almacenes; se pueden agregar más después."}>
              <Textarea rows={3} value={zonas} onChange={(e) => setZonas(e.target.value)} placeholder={"Almacén Norte\nAlmacén Sur"} className="text-[13px]" />
            </Field>
            <p className="pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Administrador de la empresa</p>
            <Field label="Nombre *"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre y apellido" className="h-9" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Usuario *"><Input value={usuarioFinal} onChange={(e) => { setUsuarioTocado(true); setUsuario(e.target.value.toLowerCase().replace(/\s/g, "")); }} className="h-9 font-mono" /></Field>
              <Field label="Correo"><Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Opcional" className="h-9" /></Field>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          {creada ? (
            <>
              <BotonCopiar texto={mensaje} />
              <Button size="sm" onClick={onCerrar}>Listo</Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" disabled={creando} onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={!listo || creando} onClick={crear}>{creando && <Loader2 className="h-4 w-4 animate-spin" />} Crear empresa</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
