"use client";
// "Reservaciones": documentos en revisión o aprobados que comprometen un producto en una ubicación.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { StatusPill } from "@/components/lem/corp";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";

export interface FilaConReserva {
  ubicacionId: string; productoId: string; ubicacion: string; sku: string; nombre: string;
  cantidad: number; reservado: number; disponible: number;
}
interface Reserva {
  movimientoId: string; referencia: string | null; tipo: "ENTRADA" | "SALIDA" | "TRANSFERENCIA" | "AJUSTE" | "OT"; estado: string;
  obra: string; destino: string | null; fecha: string; usuario: string | null; cantidad: number;
}
const RUTA_CLASE: Record<Reserva["tipo"], string> = { ENTRADA: "recepciones", TRANSFERENCIA: "transferencias", SALIDA: "salidas", AJUSTE: "ajustes", OT: "liquidaciones" };
const SIGLA: Record<Reserva["tipo"], string> = { ENTRADA: "IN", TRANSFERENCIA: "INT", SALIDA: "OUT", AJUSTE: "ADJ", OT: "LIQ" };

export function DialogoReservas({ fila, onCerrar }: { fila: FilaConReserva; onCerrar: () => void }) {
  const [reservas, setReservas] = useState<Reserva[] | null>(null);
  useEffect(() => {
    fetch(`/api/v1/stock/reservas?ubicacionId=${fila.ubicacionId}&productoId=${fila.productoId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!j.ok) throw new Error(j.error); setReservas(j.reservas); })
      .catch((e) => { toast({ title: "No se pudieron cargar las reservas", description: String(e?.message ?? e), variant: "destructive" }); setReservas([]); });
  }, [fila.ubicacionId, fila.productoId]);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-4xl sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Reservaciones — <span className="font-mono">{fila.sku}</span> — {fila.nombre}</DialogTitle>
          <p className="text-[12px] text-muted-foreground">
            {fila.ubicacion}: físico {fila.cantidad} · reservado {fila.reservado} · disponible {fila.disponible}. Se libera al validar, cancelar o regresar a borrador.
          </p>
        </DialogHeader>
        <div className="max-h-[440px] overflow-auto rounded-md border border-border">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-surface text-left text-[11.5px] text-muted-foreground">
              <tr>
                <th className="h-8 px-3">Documento</th><th className="px-3">Tipo</th><th className="px-3">Estado</th><th className="px-3">Obra</th>
                <th className="px-3">Destino</th><th className="px-3">Fecha</th><th className="px-3">Usuario</th><th className="px-3 text-right">Cantidad</th>
              </tr>
            </thead>
            <tbody>
              {reservas === null && <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground"><Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />Cargando…</td></tr>}
              {reservas?.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">Sin reservas</td></tr>}
              {reservas?.map((r) => (
                <tr key={r.movimientoId} className="border-t border-border/70">
                  <td className="px-3 py-1.5"><Link href={`/${RUTA_CLASE[r.tipo]}/${r.movimientoId}`} className="font-mono font-semibold text-primary hover:underline">{r.referencia ?? "—"}</Link></td>
                  <td className="px-3 py-1.5 font-mono text-[11.5px] text-muted-foreground">{SIGLA[r.tipo]}</td>
                  <td className="px-3 py-1.5"><StatusPill tone={r.estado === "LISTO" ? "info" : "warn"}>{r.tipo === "OT" ? "En aprobación" : r.estado === "LISTO" ? "Aprobado" : "En revisión"}</StatusPill></td>
                  <td className="px-3 py-1.5"><StatusPill tone="danger">{r.obra}</StatusPill></td>
                  <td className="max-w-[240px] truncate px-3 py-1.5">{r.destino ?? "—"}</td>
                  <td className="px-3 py-1.5 tabular-nums">{new Date(r.fecha).toLocaleDateString("es-PE")}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">{r.usuario ?? "—"}</td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-warn">{r.cantidad.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
