"use client";
// Equipos por devolver: lo retirado en casa del cliente y lo averiado.
// Primero vuelve del técnico al almacén de zona (transferencia) y después del almacén al operador (salida).
// Cada botón crea el documento en borrador con las series elegidas y lo abre para completar la guía.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Undo2 } from "lucide-react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { PageBody, StatusPill, selectCorp } from "@/components/lem/corp";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { olvidarDatos, useDatos } from "@/lib/hooks/use-datos";
import { cn } from "@/lib/utils";

interface EquipoRet { id: string; serie: string; estado: string; producto: string; sku: string; ubicacion: string | null; sot: string | null; dias: number; enDocumento: boolean }
interface Grupo { almacenId: string; nombre: string; esTecnico: boolean; zona: string | null; equipos: EquipoRet[] }
interface Datos { ok: boolean; error?: string; tecnicos: Grupo[]; almacenes: Grupo[] }
interface Socio { id: string; nombre: string; categoria: string; activo: boolean }

const DIAS_ALERTA = 15;

export default function RetiradosPage() {
  const { usuario } = useAuth();
  const { datos, error, cargando, recargar } = useDatos<Datos>("/api/v1/retirados");
  const [vista, setVista] = useState<"tecnicos" | "almacenes">("tecnicos");
  const grupos = datos ? datos[vista] : [];
  const total = (g: Grupo[]) => g.reduce((s, x) => s + x.equipos.length, 0);

  // Quién puede crear cada devolución (mismas reglas que los documentos)
  const logistica = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR";
  const puedeDevolver = (g: Grupo) => logistica || (usuario?.rol === "ALMACENERO" && !g.esTecnico && g.almacenId === usuario.almacenId);

  const pill = (k: "tecnicos" | "almacenes", texto: string, n: number) => (
    <button
      type="button" onClick={() => setVista(k)} aria-pressed={vista === k}
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors", vista === k ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
    >
      {texto}<span className={cn("tabular-nums", vista === k ? "text-background/70" : "text-muted-foreground/80")}>{n}</span>
    </button>
  );

  return (
    <AppShell>
      <PageBody>
        <div className="mb-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Operaciones</p>
          <h1 className="text-[18px] font-bold tracking-tight">Equipos por devolver</h1>
          <p className="text-[12px] text-muted-foreground">Retirados en casa del cliente y averiados: primero vuelven del técnico al almacén y luego se devuelven al operador.</p>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-1 border-b border-border pb-3">
          {pill("tecnicos", "En poder de técnicos", total(datos?.tecnicos ?? []))}
          {pill("almacenes", "En almacenes", total(datos?.almacenes ?? []))}
        </div>

        {error && <p className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">No se pudo cargar: {error}</p>}
        {cargando ? (
          <EsqueletoLista filas={3} alto="h-28" />
        ) : grupos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-12 text-center text-[13px] text-muted-foreground">
            {vista === "tecnicos" ? "Ningún técnico tiene equipos retirados o averiados por devolver." : "No hay equipos retirados o averiados en los almacenes."}
          </p>
        ) : (
          <div className="space-y-3">
            {grupos.map((g) => <TarjetaGrupo key={g.almacenId} g={g} puede={puedeDevolver(g)} onHecho={() => { olvidarDatos("/api/v1/retirados"); recargar(); }} />)}
          </div>
        )}
      </PageBody>
    </AppShell>
  );
}

function TarjetaGrupo({ g, puede, onHecho }: { g: Grupo; puede: boolean; onHecho: () => void }) {
  const router = useRouter();
  const libres = useMemo(() => g.equipos.filter((e) => !e.enDocumento), [g.equipos]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(libres.map((e) => e.id)));
  const [creando, setCreando] = useState(false);
  const [pedirOperador, setPedirOperador] = useState(false);
  const elegidos = libres.filter((e) => sel.has(e.id));
  const todos = elegidos.length === libres.length && libres.length > 0;

  const crear = async (socioId?: string) => {
    setCreando(true);
    try {
      const r = await fetch("/api/v1/retirados", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ almacenId: g.almacenId, equipoIds: elegidos.map((e) => e.id), socioId }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error);
      toast({ title: `Devolución ${j.documento.referencia} creada en borrador`, description: "Complétala (guía) y envíala a revisión." });
      onHecho();
      router.push(`/${j.documento.clase}/${j.documento.id}`);
    } catch (e) {
      toast({ title: "No se pudo crear la devolución", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setCreando(false);
      setPedirOperador(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold">{g.nombre}</p>
          <p className="text-[12px] text-muted-foreground">{g.esTecnico ? `Técnico · ${g.zona ?? "sin zona"}` : "Almacén"} · {g.equipos.length} equipo{g.equipos.length === 1 ? "" : "s"}</p>
        </div>
        {puede ? (
          <Button size="sm" disabled={!elegidos.length || creando} onClick={() => (g.esTecnico ? crear() : setPedirOperador(true))}>
            {creando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
            {g.esTecnico ? "Devolver al almacén" : "Devolver al operador"}{elegidos.length ? ` · ${elegidos.length}` : ""}
          </Button>
        ) : (
          <span className="text-[12px] text-muted-foreground">{g.esTecnico ? "La devolución la crea logística" : "Solo lectura"}</span>
        )}
      </header>
      <table className="w-full text-[12.5px]">
        <thead className="bg-muted/40 text-[11px] text-muted-foreground">
          <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-left [&>th]:font-medium">
            <th className="w-8">
              {puede && libres.length > 0 && (
                <input type="checkbox" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(libres.map((e) => e.id)))} aria-label="Elegir todos" className="accent-primary" />
              )}
            </th>
            <th>Serie</th>
            <th className="hidden sm:table-cell">Producto</th>
            <th>Estado</th>
            <th className="hidden md:table-cell">SOT</th>
            <th className="text-right">Días</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {g.equipos.map((e) => (
            <tr key={e.id} className={cn("[&>td]:px-3 [&>td]:py-2", e.enDocumento && "text-muted-foreground")}>
              <td>
                {puede && !e.enDocumento && (
                  <input
                    type="checkbox" checked={sel.has(e.id)} aria-label={`Elegir ${e.serie}`} className="accent-primary"
                    onChange={() => setSel((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })}
                  />
                )}
              </td>
              <td className="font-mono font-semibold">{e.serie}</td>
              <td className="hidden max-w-[260px] truncate sm:table-cell">{e.producto}</td>
              <td>
                {e.enDocumento
                  ? <span className="text-[11.5px]">Ya en un documento</span>
                  : <StatusPill tone={e.estado === "AVERIADO" ? "danger" : "warn"}>{e.estado === "AVERIADO" ? "Averiado" : "Retirado"}</StatusPill>}
              </td>
              <td className="hidden font-mono md:table-cell">{e.sot ?? "—"}</td>
              <td className={cn("text-right tabular-nums", e.dias >= DIAS_ALERTA * 2 ? "font-semibold text-danger" : e.dias >= DIAS_ALERTA ? "font-semibold text-warn" : "text-muted-foreground")}>{e.dias} d</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ElegirOperador abierto={pedirOperador} cantidad={elegidos.length} creando={creando} onCerrar={() => setPedirOperador(false)} onElegir={(id) => crear(id)} />
    </section>
  );
}

function ElegirOperador({ abierto, cantidad, creando, onCerrar, onElegir }: { abierto: boolean; cantidad: number; creando: boolean; onCerrar: () => void; onElegir: (socioId: string) => void }) {
  const { datos } = useDatos<{ ok: boolean; socios: Socio[] }>(abierto ? "/api/v1/socios" : null);
  const operadores = (datos?.socios ?? []).filter((s) => s.categoria === "CLIENTE" && s.activo);
  const [socioId, setSocioId] = useState("");
  const elegido = socioId || operadores[0]?.id || "";
  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && !creando && onCerrar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Devolver al operador</DialogTitle>
          <DialogDescription>Se crea una salida en borrador con {cantidad} equipo{cantidad === 1 ? "" : "s"}. Después completas la guía y la envías a revisión.</DialogDescription>
        </DialogHeader>
        {operadores.length ? (
          <select value={elegido} onChange={(e) => setSocioId(e.target.value)} className={selectCorp} aria-label="Operador">
            {operadores.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">{datos ? "No hay operadores registrados: créalos en Socios como «Cliente»." : "…"}</p>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" onClick={onCerrar} disabled={creando}>Cancelar</Button>
          <Button size="sm" onClick={() => onElegir(elegido)} disabled={!elegido || creando}>
            {creando && <Loader2 className="h-4 w-4 animate-spin" />} Crear salida
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
