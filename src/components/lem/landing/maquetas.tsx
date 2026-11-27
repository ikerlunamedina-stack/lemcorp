// Maquetas estáticas del producto para la página pública (datos de ejemplo, sin llamadas al servidor).
// Imitan las pantallas reales de LEMCORP: stock por cuadrilla, flujo de aprobación y liquidación en el celular.
import { cn } from "@/lib/utils";

/** Fondo "pintado" cálido detrás de las maquetas (sin imágenes). */
export function LienzoPintado({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn("relative overflow-hidden rounded-[10px]", className)}
      style={{
        background:
          "radial-gradient(120% 80% at 15% 10%, #cfc6b2 0%, transparent 55%)," +
          "radial-gradient(90% 70% at 85% 25%, #b7b49d 0%, transparent 60%)," +
          "radial-gradient(120% 90% at 50% 100%, #6f6a55 0%, transparent 65%)," +
          "linear-gradient(180deg, #d8d0bd 0%, #a9a48c 55%, #7c7762 100%)",
      }}
    >
      {children}
    </div>
  );
}

/** Ventana de aplicación de escritorio (tres puntos + título). */
export function Ventana({ titulo, children, className }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-[9px] border border-black/40 bg-[#1b1a16] text-[#e8e6e1] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)]", className)}>
      <div className="relative flex h-7 items-center border-b border-white/[0.06] px-3">
        <span className="flex gap-1.5">
          <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <i className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </span>
        <span className="absolute inset-x-0 text-center text-[10.5px] text-white/45">{titulo}</span>
      </div>
      {children}
    </div>
  );
}

const fila = "grid grid-cols-[1fr_44px_56px_58px] sm:grid-cols-[64px_1fr_52px_58px_56px_60px] items-center gap-2 border-b border-white/[0.05] px-3 py-[7px] text-[10.5px]";
const STOCK = [
  ["STOCK", "Cable drop 1 hilo", "1,400", "45", "0", "1,355"],
  ["STOCK", "Conector RJ45", "430", "10", "0", "420"],
  ["STOCK", "ONT GPON", "12", "1", "0", "11"],
  ["STOCK", "Decodificador HD", "4", "0", "0", "4"],
  ["RETIRO", "ONT GPON", "0", "0", "2", "0"],
  ["STOCK", "Roseta óptica", "80", "0", "0", "80"],
];

/** Pantalla de stock de un almacén: Físico · Reservado · En tránsito · Disponible. */
export function MaquetaStock() {
  return (
    <div className="flex min-h-[300px]">
      <aside className="hidden w-[150px] shrink-0 border-r border-white/[0.06] p-2.5 text-[10.5px] sm:block">
        <p className="mb-1.5 px-1.5 text-[9.5px] uppercase tracking-wider text-white/35">Almacenes</p>
        {["Almacén Norte", "Almacén Sur", "Almacén Este"].map((a, i) => (
          <p key={a} className={cn("rounded px-1.5 py-1", i === 0 ? "bg-white/[0.07] text-white/90" : "text-white/55")}>{a}</p>
        ))}
        <p className="mb-1.5 mt-3 px-1.5 text-[9.5px] uppercase tracking-wider text-white/35">Cuadrillas</p>
        {["Yola Ponce", "Marco Salas", "Rosa Medina"].map((a) => <p key={a} className="px-1.5 py-1 text-white/55">{a}</p>)}
      </aside>
      <div className="min-w-0 flex-1">
        <div className="px-3 pb-2 pt-3">
          <p className="text-[9px] uppercase tracking-wider text-white/35">Stock</p>
          <p className="text-[13px] font-semibold tracking-tight">ALMACÉN NORTE</p>
          <p className="text-[10px] text-white/40">Vista resumen</p>
        </div>
        <div className="overflow-hidden">
          <div className={cn(fila, "text-[9.5px] text-white/40")}>
            <span className="hidden sm:block">Ubicación</span><span>Producto</span><span className="text-right">Físico</span><span className="text-right">Reservado</span><span className="hidden text-right sm:block">Tránsito</span><span className="text-right">Disponible</span>
          </div>
          {STOCK.map((r) => (
            <div key={r[0] + r[1]} className={fila}>
              <span className="hidden text-white/60 sm:block">{r[0]}</span>
              <span className="truncate">{r[1]}</span>
              <span className="text-right font-medium tabular-nums">{r[2]}</span>
              <span className={cn("text-right tabular-nums", r[3] !== "0" ? "text-[#e8a33d]" : "text-white/30")}>{r[3]}</span>
              <span className={cn("hidden text-right tabular-nums sm:block", r[4] !== "0" ? "text-[#6ea8fe]" : "text-white/30")}>{r[4]}</span>
              <span className={cn("text-right font-medium tabular-nums", r[5] !== "0" ? "text-[#5fbf7f]" : "text-white/30")}>{r[5]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Tarjeta flotante: una liquidación en el celular del técnico. */
export function MaquetaCelular({ className }: { className?: string }) {
  return (
    <div className={cn("w-[210px] overflow-hidden rounded-[22px] border-[5px] border-[#0d0c0a] bg-[#1b1a16] text-[#e8e6e1] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.7)]", className)}>
      <div className="mx-auto mt-1.5 h-1 w-12 rounded-full bg-white/10" />
      <div className="space-y-2.5 p-3 text-[10px]">
        <div>
          <p className="text-[8.5px] uppercase tracking-wider text-white/35">SOT</p>
          <div className="flex items-center gap-1.5">
            <p className="font-mono text-[13px] font-semibold">70010003</p>
            <span className="rounded bg-[#e8a33d]/15 px-1 py-px text-[8.5px] font-semibold text-[#e8a33d]">En aprobación</span>
          </div>
        </div>
        <div className="rounded-md border border-white/[0.07] p-2">
          <p className="text-white/45">Cliente</p>
          <p>Calle Ejemplo 789</p>
        </div>
        <div>
          <p className="mb-1 text-[9px] font-semibold text-white/60">Instalado</p>
          {[["Cable drop", "45 m"], ["Conector RJ45", "2"], ["ONT GPON", "✓ 1 serie"]].map(([a, b]) => (
            <div key={a} className="flex justify-between border-b border-white/[0.05] py-1"><span>{a}</span><span className="text-white/60">{b}</span></div>
          ))}
        </div>
        <div>
          <p className="mb-1 text-[9px] font-semibold text-white/60">Retirado</p>
          <div className="flex justify-between py-1"><span>ONT GPON</span><span className="font-mono text-[9px] text-white/60">HWTC-0001</span></div>
        </div>
        <div className="rounded-md bg-white/[0.08] py-1.5 text-center text-[10px] font-medium">Enviado a logística</div>
      </div>
    </div>
  );
}

const PASOS = [
  { nombre: "Borrador", nota: "Se arma la transferencia", tono: "bg-white/10 text-white/70" },
  { nombre: "En revisión", nota: "Solo lectura · material reservado", tono: "bg-[#e8a33d]/15 text-[#e8a33d]" },
  { nombre: "Aprobado", nota: "Listo para validar", tono: "bg-[#6ea8fe]/15 text-[#6ea8fe]" },
  { nombre: "Hecho", nota: "Sale del Norte, entra a la cuadrilla", tono: "bg-[#5fbf7f]/15 text-[#5fbf7f]" },
];

/** Documento de transferencia con su recorrido de estados. */
export function MaquetaAprobacion() {
  return (
    <div className="p-4 text-[11px]">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[13px] font-semibold">LEM/INT/00012</span>
          <span className="rounded bg-[#6ea8fe]/15 px-1.5 py-px text-[9.5px] font-semibold text-[#6ea8fe]">Aprobado</span>
        </div>
        <span className="rounded-md bg-[#3b5bdb] px-2.5 py-1 text-[10px] font-medium text-white">Validar</span>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border border-white/[0.07] p-3 text-[10.5px]">
        {[["Operación", "Consignación entregada"], ["Proyecto", "Fibra Lima"], ["Origen", "Almacén Norte · STOCK"], ["Destino", "Yola Ponce · STOCK"]].map(([k, v]) => (
          <div key={k}><p className="text-white/40">{k}</p><p className="truncate">{v}</p></div>
        ))}
      </div>
      <ol className="space-y-2">
        {PASOS.map((p, i) => (
          <li key={p.nombre} className="flex items-center gap-3">
            <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9.5px] font-semibold", i <= 2 ? "bg-white/90 text-[#1b1a16]" : "border border-white/20 text-white/40")}>{i + 1}</span>
            <span className={cn("rounded px-1.5 py-px text-[9.5px] font-semibold", p.tono)}>{p.nombre}</span>
            <span className="text-white/45">{p.nota}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Centros de distribución: almacenes de zona y cuadrillas. */
export function MaquetaCentros() {
  return (
    <div className="p-4">
      <p className="mb-2 text-[9.5px] uppercase tracking-wider text-white/40">Almacenes principales</p>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[["Almacén Norte", 6], ["Almacén Sur", 6], ["Almacén Este", 5]].map(([n, i]) => (
          <div key={n} className="rounded-md border border-[#3b5bdb]/25 bg-gradient-to-br from-[#3b5bdb]/25 to-[#3b5bdb]/5 p-2.5">
            <p className="truncate text-[10.5px] font-semibold uppercase">{n}</p>
            <p className="text-[8.5px] uppercase text-white/40">Almacén principal</p>
            <p className="mt-2 text-[8.5px] text-white/40">Ítems</p>
            <p className="text-[13px] font-bold">{i}</p>
          </div>
        ))}
      </div>
      <p className="mb-2 text-[9.5px] uppercase tracking-wider text-white/40">Contratas / cuadrillas · 9</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[["Yola Ponce", 4], ["Marco Salas", 6], ["Rosa Medina", 6]].map(([n, i]) => (
          <div key={n} className="rounded-md border border-orange-500/15 bg-gradient-to-br from-orange-700/25 to-red-950/5 p-2.5">
            <p className="truncate text-[10.5px] font-semibold uppercase">{n}</p>
            <p className="text-[8.5px] uppercase text-white/40">Contratista · Norte</p>
            <p className="mt-2 text-[8.5px] text-white/40">Ítems</p>
            <p className="text-[13px] font-bold">{i}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
