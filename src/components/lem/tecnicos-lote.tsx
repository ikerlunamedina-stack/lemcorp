"use client";
// Configurar técnicos en lote (Proyectos y almacenes → Técnicos, solo administrador):
//  - "Completar desde Excel": Técnico · DNI · Zona → revisar → guardar.
//  - "Crear usuarios": un usuario por técnico con almacén y DNI (usuario = DNI, contraseña temporal que se ve UNA vez).
import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, KeyRound, Loader2 } from "lucide-react";
import { StatusPill, type Tono } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { descargarCsv } from "@/lib/documentos-meta";

type Estado = "crea" | "actualiza" | "sin_cambios" | "no_encontrado" | "zona_no_encontrada" | "sin_almacen" | "dni_invalido" | "dni_repetido" | "repetido";
const META: Record<Estado, { label: string; tone: Tono }> = {
  crea: { label: "Se crea", tone: "ok" },
  actualiza: { label: "Se actualiza", tone: "ok" },
  sin_cambios: { label: "Sin cambios", tone: "neutral" },
  no_encontrado: { label: "No encontrado", tone: "warn" },
  zona_no_encontrada: { label: "Zona no encontrada", tone: "warn" },
  sin_almacen: { label: "Sin almacén", tone: "warn" },
  dni_invalido: { label: "DNI no válido", tone: "danger" },
  dni_repetido: { label: "DNI repetido", tone: "danger" },
  repetido: { label: "Repetido", tone: "warn" },
};

async function enviar<T>(cuerpo: unknown): Promise<T> {
  const r = await fetch("/api/v1/personas/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error ?? "No se pudo completar");
  return j as T;
}

/** Filas pegadas de Excel: Técnico · DNI · Zona (la fila de títulos se ignora). */
function leer(texto: string) {
  const lineas = texto.replace(/\r/g, "").split("\n").map((l) => l.split(/\t|;/).map((c) => c.trim())).filter((c) => c.some(Boolean));
  const sinTitulo = lineas.length && /T[EÉ]CNICO|NOMBRE/i.test(lineas[0][0] ?? "") ? lineas.slice(1) : lineas;
  return sinTitulo.map((c) => ({ tecnico: c[0] ?? "", dni: c[1] || undefined, zona: c[2] || undefined })).filter((f) => f.tecnico);
}

export function BotonesTecnicosLote({ onCambio, crearNuevosPorDefecto = false, solo }: { onCambio: () => Promise<void>; crearNuevosPorDefecto?: boolean; solo?: "excel" | "usuarios" }) {
  const [completar, setCompletar] = useState(false);
  const [usuarios, setUsuarios] = useState(false);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {solo !== "usuarios" && <Button size="sm" variant="outline" onClick={() => setCompletar(true)}><FileSpreadsheet className="h-4 w-4" /> Técnicos desde Excel</Button>}
        {solo !== "excel" && <Button size="sm" variant="outline" onClick={() => setUsuarios(true)}><KeyRound className="h-4 w-4" /> Crear usuarios de técnicos</Button>}
      </div>
      {completar && <DialogoCompletar onCerrar={() => setCompletar(false)} onCambio={onCambio} crearNuevosPorDefecto={crearNuevosPorDefecto} />}
      {usuarios && <DialogoUsuarios onCerrar={() => setUsuarios(false)} onCambio={onCambio} />}
    </>
  );
}

function DialogoCompletar({ onCerrar, onCambio, crearNuevosPorDefecto }: { onCerrar: () => void; onCambio: () => Promise<void>; crearNuevosPorDefecto: boolean }) {
  const [texto, setTexto] = useState("");
  const [crearNuevos, setCrearNuevos] = useState(crearNuevosPorDefecto);
  const [revision, setRevision] = useState<{ resultados: { tecnico: string; estado: Estado; detalle: string }[]; porActualizar: number } | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const filas = leer(texto);

  const ir = async (guardar: boolean) => {
    setTrabajando(true);
    try {
      const r = await enviar<{ resultados: { tecnico: string; estado: Estado; detalle: string }[]; porActualizar: number; actualizados: number; nuevos?: number }>({ accion: "completar", filas, guardar, crearNuevos });
      if (guardar) {
        const nuevos = r.nuevos ?? 0, cambiados = r.actualizados - nuevos;
        const partes = [nuevos ? `${nuevos} dado${nuevos === 1 ? "" : "s"} de alta` : "", cambiados ? `${cambiados} actualizado${cambiados === 1 ? "" : "s"}` : ""].filter(Boolean);
        toast({ title: `Técnicos: ${partes.join(" y ") || "sin cambios"}` });
        await onCambio();
        onCerrar();
      } else setRevision(r);
    } catch (e) {
      toast({ title: "No se pudo", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !trabajando && onCerrar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Técnicos desde Excel</DialogTitle>
          <DialogDescription>Columnas: <b>Técnico</b> (apellidos y nombres, código de su almacén o DNI) · <b>DNI</b> · <b>Zona</b> (código o nombre del almacén de zona). Las columnas vacías no se cambian.</DialogDescription>
        </DialogHeader>
        {!revision ? (
          <>
            <Textarea rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={"TÉCNICO\tDNI\tZONA\nPérez Gómez Juan\t40000001\tNORTE"} className="font-mono text-[12px]" aria-label="Filas del Excel" />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
              <span>{filas.length ? `${filas.length} fila${filas.length === 1 ? "" : "s"} leída${filas.length === 1 ? "" : "s"}` : "Pega las filas desde Excel"}</span>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={crearNuevos} onChange={(e) => { setCrearNuevos(e.target.checked); setRevision(null); }} />
                Dar de alta a los que no existan (con su almacén en la zona)
              </label>
            </div>
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-muted text-[11px] text-muted-foreground"><tr className="[&>th]:px-2.5 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-medium"><th>Técnico</th><th>Resultado</th></tr></thead>
              <tbody className="divide-y divide-border">
                {revision.resultados.map((r, i) => (
                  <tr key={i} className="[&>td]:px-2.5 [&>td]:py-1.5">
                    <td className="max-w-[200px] truncate">{r.tecnico}</td>
                    <td><StatusPill tone={META[r.estado].tone}>{META[r.estado].label}</StatusPill> <span className="ml-1 text-[11px] text-muted-foreground">{r.detalle}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          {revision ? (
            <>
              <Button variant="outline" size="sm" disabled={trabajando} onClick={() => setRevision(null)}>Volver</Button>
              <Button size="sm" disabled={!revision.porActualizar || trabajando} onClick={() => ir(true)}>{trabajando && <Loader2 className="h-4 w-4 animate-spin" />} Guardar {revision.porActualizar}</Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={!filas.length || trabajando} onClick={() => ir(false)}>{trabajando && <Loader2 className="h-4 w-4 animate-spin" />} Revisar</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface Propuesta { almacenId: string; nombre: string; usuario: string; ocupado: boolean }
function DialogoUsuarios({ onCerrar, onCambio }: { onCerrar: () => void; onCambio: () => Promise<void> }) {
  const [datos, setDatos] = useState<{ propuesta: Propuesta[]; sinDni: string[] } | null>(null);
  const [creados, setCreados] = useState<{ nombre: string; usuario: string; password: string }[] | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  // Al abrir: revisar qué técnicos recibirían usuario (no crea nada todavía)
  useEffect(() => {
    let vivo = true;
    enviar<{ propuesta: Propuesta[]; sinDni: string[] }>({ accion: "usuarios", guardar: false })
      .then((r) => { if (vivo) setDatos(r); })
      .catch((e) => { if (vivo) { toast({ title: "No se pudo revisar", description: String(e?.message ?? e), variant: "destructive" }); onCerrar(); } });
    return () => { vivo = false; };
  }, [onCerrar]);
  const aCrear = (datos?.propuesta ?? []).filter((p) => !p.ocupado);

  const crear = async () => {
    setTrabajando(true);
    try {
      const r = await enviar<{ creados: { nombre: string; usuario: string; password: string }[]; errores?: string[] }>({ accion: "usuarios", guardar: true });
      setCreados(r.creados);
      if (r.errores?.length) toast({ title: `${r.errores.length} no se pudieron crear`, description: r.errores.slice(0, 3).join(" · "), variant: "destructive" });
      await onCambio();
    } catch (e) {
      toast({ title: "No se pudieron crear", description: String((e as Error)?.message ?? e), variant: "destructive" });
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && !trabajando && onCerrar()}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Crear usuarios de técnicos</DialogTitle>
          <DialogDescription>
            Un usuario por técnico con almacén que todavía no tiene: el <b>usuario es su DNI</b> y la contraseña es temporal (la cambia en su primer ingreso).
          </DialogDescription>
        </DialogHeader>
        {creados ? (
          <>
            <p className="rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px]">
              Las contraseñas solo se muestran <b>ahora</b>. Descárgalas y entrégaselas a cada técnico en privado.
            </p>
            <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border">
              <table className="w-full text-[12.5px]">
                <thead className="sticky top-0 bg-muted text-[11px] text-muted-foreground"><tr className="[&>th]:px-2.5 [&>th]:py-1.5 [&>th]:text-left [&>th]:font-medium"><th>Técnico</th><th>Usuario</th><th>Contraseña temporal</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {creados.map((c) => <tr key={c.usuario} className="[&>td]:px-2.5 [&>td]:py-1.5"><td>{c.nombre}</td><td className="font-mono">{c.usuario}</td><td className="font-mono">{c.password}</td></tr>)}
                </tbody>
              </table>
            </div>
          </>
        ) : !datos ? (
          <p className="flex items-center gap-2 py-6 text-[13px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Revisando técnicos…</p>
        ) : (
          <div className="min-h-0 flex-1 space-y-3 overflow-auto text-[12.5px]">
            <p>{aCrear.length ? <>Se crearán <b>{aCrear.length}</b> usuario{aCrear.length === 1 ? "" : "s"}.</> : "No hay técnicos para crear usuario."}</p>
            {aCrear.length > 0 && (
              <ul className="max-h-48 divide-y divide-border overflow-auto rounded-md border border-border">
                {aCrear.map((p) => <li key={p.almacenId} className="flex justify-between gap-3 px-3 py-1.5"><span className="truncate">{p.nombre}</span><span className="font-mono text-muted-foreground">{p.usuario}</span></li>)}
              </ul>
            )}
            {datos.propuesta.some((p) => p.ocupado) && <p className="text-muted-foreground">Se saltan {datos.propuesta.filter((p) => p.ocupado).length} porque su DNI ya se usa como usuario.</p>}
            {datos.sinDni.length > 0 && <p className="text-muted-foreground">Sin DNI (agrégalo primero): {datos.sinDni.slice(0, 6).join(", ")}{datos.sinDni.length > 6 ? `… y ${datos.sinDni.length - 6} más` : ""}</p>}
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          {creados ? (
            <>
              <Button variant="outline" size="sm" onClick={() => descargarCsv("usuarios-tecnicos.csv", ["Técnico", "Usuario", "Contraseña temporal"], creados.map((c) => [c.nombre, c.usuario, c.password]))}>
                <Download className="h-4 w-4" /> Descargar
              </Button>
              <Button size="sm" onClick={onCerrar}>Listo</Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" disabled={trabajando} onClick={onCerrar}>Cancelar</Button>
              <Button size="sm" disabled={!aCrear.length || trabajando} onClick={crear}>{trabajando && <Loader2 className="h-4 w-4 animate-spin" />} Crear {aCrear.length || ""}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
