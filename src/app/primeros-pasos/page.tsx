"use client";
// Primeros pasos: la guía que ve el administrador de una empresa nueva para dejarla lista
// (zonas, operador, productos, técnicos, usuarios, equipo y primera recepción). Cada paso se marca
// solo cuando está hecho (lo calcula el servidor) y trae su acción ahí mismo o el enlace a su pantalla.
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, Loader2 } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { Field, PageBody, selectCorp } from "@/components/lem/corp";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { BotonesTecnicosLote } from "@/components/lem/tecnicos-lote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { nombresUnicos } from "@/lib/normalizar";
import { cn } from "@/lib/utils";

interface Paso { id: string; titulo: string; descripcion: string; hecho: boolean; estado: string; opcional?: boolean }
interface Obra { id: string; nombre: string; zonas: { id: string; nombre: string; codigo: string | null }[] }
interface Datos { ok: boolean; error?: string; pasos: Paso[]; listos: number; total: number; obras: Obra[] }

const URL_PASOS = "/api/v1/primeros-pasos";

async function enviarJson(url: string, cuerpo: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error ?? "No se pudo guardar");
  return j;
}
const avisarError = (e: unknown) => toast({ title: "No se pudo", description: String((e as Error)?.message ?? e), variant: "destructive" });

export default function PrimerosPasosPage() {
  const { usuario } = useAuth();
  const puede = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const esAdmin = usuario?.rol === "ADMIN";
  const { datos, error, cargando, recargar } = useDatos<Datos>(puede ? URL_PASOS : null);
  // undefined = se abre solo el siguiente paso pendiente; null = todos cerrados; id = el que eligió la persona
  const [abierto, setAbierto] = useState<string | null | undefined>(undefined);

  const pasos = datos?.pasos ?? [];
  const siguiente = pasos.find((p) => !p.hecho && !p.opcional) ?? null;
  const abiertoId = abierto === undefined ? siguiente?.id ?? null : abierto;
  const refrescar = async () => { olvidarDatos(URL_PASOS); recargar(); };
  // Al terminar una acción se vuelve a abrir solo el siguiente paso pendiente
  const alTerminar = async () => { setAbierto(undefined); await refrescar(); };
  const listos = datos?.listos ?? 0, total = datos?.total ?? 0;
  const completo = !!datos && listos === total;
  const zonas = (datos?.obras ?? []).reduce((s, o) => s + o.zonas.length, 0);

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Administración</p>
          <h1 className="text-[18px] font-bold tracking-tight">Primeros pasos</h1>
          <p className="text-[12px] text-muted-foreground">Lo básico para empezar a trabajar con Pirwa, en orden. Cada paso se marca solo cuando está hecho.</p>
        </div>

        {usuario && !puede ? (
          <p className="py-16 text-center text-[13px] text-muted-foreground">Esta guía es para el administrador o logística.</p>
        ) : (
          <div className="max-w-3xl space-y-4">
            {error && <p className="rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo revisar: {error}</p>}
            {!usuario || cargando ? (
              <EsqueletoLista filas={7} alto="h-12" />
            ) : datos ? (
              <>
                <section className="rounded-lg border border-border bg-card px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[13px] font-medium">{completo ? "Tu empresa está lista para trabajar" : `${listos} de ${total} pasos listos`}</p>
                    {!completo && siguiente && <p className="truncate text-[12px] text-muted-foreground">Sigue: {siguiente.titulo}</p>}
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={listos}>
                    <div className={cn("h-full rounded-full transition-[width] duration-500", completo ? "bg-ok" : "bg-primary")} style={{ width: `${total ? (listos / total) * 100 : 0}%` }} />
                  </div>
                  {completo && (
                    <p className="mt-2 text-[12px] text-muted-foreground">
                      Para afinar detalles (precios, MAC de los equipos, herramientas) revisa{" "}
                      <Link href="/puesta-a-punto" className="font-medium text-primary hover:underline">Puesta a punto</Link>.
                    </p>
                  )}
                </section>

                <ol className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                  {pasos.map((p, i) => {
                    const abiertoEste = abiertoId === p.id;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setAbierto(abiertoEste ? null : p.id)}
                          aria-expanded={abiertoEste}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40"
                        >
                          <span
                            className={cn(
                              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11.5px] font-semibold tabular-nums",
                              p.hecho ? "border-ok/40 bg-ok/10 text-ok" : abiertoEste ? "border-primary text-primary" : "border-border text-muted-foreground",
                            )}
                          >
                            {p.hecho ? <Check className="h-3.5 w-3.5" /> : i + 1}
                          </span>
                          <span className={cn("min-w-0 flex-1 text-[13.5px] font-medium", p.hecho && !abiertoEste && "text-muted-foreground")}>
                            {p.titulo}
                            {p.opcional && <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">opcional</span>}
                          </span>
                          <span className="hidden max-w-[45%] shrink-0 truncate text-[12px] text-muted-foreground sm:block">{p.estado}</span>
                          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", abiertoEste && "rotate-180")} />
                        </button>
                        {abiertoEste && (
                          <div className="space-y-3 px-4 pb-4 sm:pl-[52px]">
                            <p className="text-[12.5px] text-muted-foreground">
                              <span className="font-medium text-foreground sm:hidden">{p.estado} · </span>
                              {p.descripcion}
                            </p>
                            <AccionPaso paso={p} obras={datos.obras} zonas={zonas} esAdmin={esAdmin} onHecho={alTerminar} onCambio={refrescar} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            ) : null}
          </div>
        )}
      </PageBody>
    </AppShell>
  );
}

/** Botón que lleva a otra pantalla (mismo aspecto que los botones) */
function Ir({ href, children, principal }: { href: string; children: ReactNode; principal?: boolean }) {
  return (
    <Button asChild size="sm" variant={principal ? "default" : "outline"}>
      <Link href={href}>{children} <ArrowRight className="h-3.5 w-3.5" /></Link>
    </Button>
  );
}

const Nota = ({ children }: { children: ReactNode }) => <p className="text-[12px] text-muted-foreground">{children}</p>;

function AccionPaso({ paso, obras, zonas, esAdmin, onHecho, onCambio }: {
  paso: Paso; obras: Obra[]; zonas: number; esAdmin: boolean; onHecho: () => Promise<void>; onCambio: () => Promise<void>;
}) {
  switch (paso.id) {
    case "zonas":
      return <AccionZonas obras={obras} esAdmin={esAdmin} onHecho={onHecho} />;
    case "operador":
      return paso.hecho ? (
        <div className="flex flex-wrap gap-2"><Ir href="/socios">Ver en Socios</Ir></div>
      ) : (
        <AccionOperador onHecho={onHecho} />
      );
    case "productos":
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Ir href="/productos?importar=1" principal={!paso.hecho}>Importar desde Excel</Ir>
            {paso.hecho && <Ir href="/productos">Ver catálogo</Ir>}
          </div>
          <Nota>Pega o sube la lista de materiales del operador. Los que tienen serie (routers, ONT, decos) se marcan con «Lleva serie».</Nota>
        </div>
      );
    case "tecnicos":
      if (!esAdmin) return <div className="flex flex-wrap gap-2"><Ir href="/estructura">Proyectos y almacenes</Ir></div>;
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <BotonesTecnicosLote solo="excel" crearNuevosPorDefecto onCambio={onCambio} />
            <Ir href="/estructura">Uno por uno</Ir>
          </div>
          <Nota>
            Copia de tu Excel tres columnas: <span className="text-foreground">Apellidos y nombres · DNI · Zona</span> (el nombre del almacén de zona).
            {zonas === 0 && " Antes crea los almacenes de zona (paso 1)."}
          </Nota>
        </div>
      );
    case "usuarios":
      if (!esAdmin) return <Nota>Los crea el administrador de la empresa.</Nota>;
      return (
        <div className="space-y-2">
          <BotonesTecnicosLote solo="usuarios" onCambio={onCambio} />
          <Nota>Se crea uno por técnico con DNI. La contraseña temporal se muestra una sola vez: descárgala y entrégasela a cada uno; al entrar la cambian.</Nota>
        </div>
      );
    case "equipo":
      return esAdmin ? (
        <div className="flex flex-wrap gap-2"><Ir href="/usuarios">Usuarios y roles</Ir></div>
      ) : (
        <Nota>Los crea el administrador de la empresa.</Nota>
      );
    case "recepcion":
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Ir href="/recepciones/nuevo" principal={!paso.hecho}>Nueva recepción</Ir>
            {paso.hecho && <Ir href="/recepciones">Ver recepciones</Ir>}
          </div>
          <Nota>Ten a la mano la guía de remisión del operador: se pide para validar. Luego repartes el material a tus técnicos con una transferencia.</Nota>
        </div>
      );
    default:
      return null;
  }
}

function AccionZonas({ obras, esAdmin, onHecho }: { obras: Obra[]; esAdmin: boolean; onHecho: () => Promise<void> }) {
  const [obraId, setObraId] = useState(obras[0]?.id ?? "");
  const [texto, setTexto] = useState("");
  const [creando, setCreando] = useState(false);
  const nombres = nombresUnicos(texto.split("\n"));
  const conZonas = obras.filter((o) => o.zonas.length);

  if (!obras.length) {
    return (
      <div className="space-y-2">
        <Nota>Primero crea un proyecto (por ejemplo «Claro Altas Lima»).</Nota>
        <div className="flex flex-wrap gap-2"><Ir href="/estructura" principal>Proyectos y almacenes</Ir></div>
      </div>
    );
  }

  const crear = async () => {
    setCreando(true);
    try {
      const r = (await enviarJson(URL_PASOS, { accion: "zonas", obraId: obraId || obras[0].id, nombres })) as { creados: string[]; errores: string[] };
      if (r.creados.length) toast({ title: r.creados.length === 1 ? "Almacén creado" : `${r.creados.length} almacenes creados`, description: r.creados.join(", ") });
      if (r.errores.length) toast({ title: r.creados.length ? "Algunos no se crearon" : "No se crearon", description: r.errores.join(" · "), variant: "destructive" });
      if (r.creados.length) { setTexto(""); await onHecho(); }
    } catch (e) {
      avisarError(e);
    } finally {
      setCreando(false);
    }
  };

  return (
    <div className="space-y-3">
      {conZonas.length > 0 && (
        <ul className="space-y-0.5 text-[12.5px]">
          {conZonas.map((o) => (
            <li key={o.id}><span className="text-muted-foreground">{o.nombre}:</span> {o.zonas.map((z) => z.nombre).join(", ")}</li>
          ))}
        </ul>
      )}
      {esAdmin ? (
        <div className="max-w-md space-y-3">
          {obras.length > 1 && (
            <Field label="Proyecto">
              <select className={selectCorp} value={obraId} onChange={(e) => setObraId(e.target.value)}>
                {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </select>
            </Field>
          )}
          <Field label={conZonas.length ? "Agregar almacenes de zona (uno por línea)" : "Almacenes de zona (uno por línea)"}>
            <Textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"Almacén Norte\nAlmacén Sur"} className="text-[13px]" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!nombres.length || nombres.length > 30 || creando} onClick={crear}>
              {creando && <Loader2 className="h-4 w-4 animate-spin" />}
              {nombres.length > 1 ? `Crear ${nombres.length} almacenes` : "Crear almacén"}
            </Button>
            <Ir href="/estructura">Proyectos y almacenes</Ir>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2"><Ir href="/estructura">Proyectos y almacenes</Ir></div>
      )}
    </div>
  );
}

function AccionOperador({ onHecho }: { onHecho: () => Promise<void> }) {
  const [nombre, setNombre] = useState("");
  const [ruc, setRuc] = useState("");
  const [guardando, setGuardando] = useState(false);
  const listo = nombre.trim().length >= 2 && (!ruc || ruc.length === 11);

  const guardar = async () => {
    setGuardando(true);
    try {
      await enviarJson("/api/v1/socios", { nombre: nombre.trim(), ruc: ruc || undefined, categoria: "CLIENTE" });
      toast({ title: "Operador registrado", description: nombre.trim() });
      olvidarDatos("/api/v1/socios");
      await onHecho();
    } catch (e) {
      avisarError(e);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="max-w-md space-y-3" onSubmit={(e) => { e.preventDefault(); if (listo && !guardando) void guardar(); }}>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Nombre" className="col-span-2"><Input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Claro Perú" className="h-9" /></Field>
        <Field label="RUC"><Input value={ruc} onChange={(e) => setRuc(e.target.value.replace(/\D/g, "").slice(0, 11))} inputMode="numeric" placeholder="Opcional" className="h-9 font-mono" /></Field>
      </div>
      <Button type="submit" size="sm" disabled={!listo || guardando}>{guardando && <Loader2 className="h-4 w-4 animate-spin" />} Registrar operador</Button>
    </form>
  );
}
