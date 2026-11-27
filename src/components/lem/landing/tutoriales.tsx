"use client";
// Vídeo tutorial de la portada, hecho en código: un recorrido completo por el sistema (transferencia →
// stock y series de la cuadrilla → liquidación en el celular → validación de logística) con réplicas de
// las pantallas reales que se "usan" solas. El cursor busca el elemento real de la réplica (data-tut)
// y solo hace clic cuando ha llegado. Se reproduce únicamente cuando está a la vista.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { LienzoPintado } from "@/components/lem/landing/maquetas";
import { Telefono } from "@/components/lem/landing/sistema";
import {
  Escalar, PantallaCentros, PantallaMisSOT, PantallaSOT, PantallaStock, PantallaTransferencia, type EstadoSOT, type EstadoTransferencia,
} from "@/components/lem/landing/replica";

const ANCHO = 1200, ALTO = 720;
/** Tiempo que tarda el cursor en llegar antes de hacer clic. */
const MOVER = 800;
const TICK = 50;

type Pantalla = "transferencia" | "centros" | "stock" | "misSot" | "sotMovil" | "sotLog";
interface Estado {
  pantalla: Pantalla;
  tr: EstadoTransferencia;
  centrosActiva?: string;
  porSerie: boolean;
  stockResaltar?: string;
  tocada: boolean;
  sot: EstadoSOT;
  tecleo?: number;
}
interface Paso { at: number; texto?: string; objetivo?: string; clic?: boolean; efecto?: (s: Estado, t: number) => Estado }

const INICIAL: Estado = {
  pantalla: "transferencia",
  tr: { estado: "NUEVO", destino: false },
  porSerie: false,
  tocada: false,
  sot: { estado: "PENDIENTE" },
};
const tr = (s: Estado, c: Partial<EstadoTransferencia>): Estado => ({ ...s, tr: { ...s.tr, ...c } });
const sot = (s: Estado, c: Partial<EstadoSOT>): Estado => ({ ...s, sot: { ...s.sot, ...c } });
const SERIE_RETIRO = "ONTVIEJA0003";

const CAPITULOS = [
  { at: 0, titulo: "Transferencia a una cuadrilla" },
  { at: 20000, titulo: "Stock y series del técnico" },
  { at: 32000, titulo: "Liquidación desde el celular" },
  { at: 59500, titulo: "Logística valida la SOT" },
];
const DURACION = 72500;

const PASOS: Paso[] = [
  // ── 1. Transferencia ──
  { at: 0, texto: "Logística crea la transferencia: tipo de operación, proyecto, guía de remisión y almacén de origen.", objetivo: "destino" },
  { at: 2000, objetivo: "destino", clic: true, texto: "Como destino solo aparecen las cuadrillas de la zona del Almacén Norte.", efecto: (s) => tr(s, { comboDestino: true }) },
  { at: 3800, objetivo: "op-yola", clic: true, efecto: (s) => tr(s, { comboDestino: false, destino: true }) },
  { at: 5300, objetivo: "guardar", clic: true, texto: "Al guardar queda en borrador y aparece el material que hay en el Almacén Norte.", efecto: (s) => tr(s, { estado: "BORRADOR" }) },
  { at: 7600, objetivo: "prod-DM-RJ45", clic: true, texto: "Se añade lo que sale; solo se puede elegir lo que hay en el almacén de origen.", efecto: (s) => tr(s, { linea: true, cantidad: 1 }) },
  { at: 9000, objetivo: "cantidad", clic: true, texto: "…con su cantidad: 10 conectores RJ45.", efecto: (s) => tr(s, { cantidad: 10, resaltar: "cantidad" }) },
  { at: 10800, objetivo: "revision", clic: true, texto: "Enviar a revisión: queda en solo lectura y el material se reserva para que nadie más lo comprometa.", efecto: (s) => tr(s, { estado: "EN_REVISION", resaltar: undefined }) },
  { at: 13600, objetivo: "aprobar", clic: true, texto: "Logística lo revisa y lo aprueba.", efecto: (s) => tr(s, { estado: "LISTO" }) },
  { at: 15600, objetivo: "validar", clic: true, texto: "Validar exige la guía de remisión y pide confirmación.", efecto: (s) => tr(s, { confirmar: true }) },
  { at: 17400, objetivo: "confirmar", clic: true, texto: "Validado: el material sale del Almacén Norte y entra al almacén de Yola Ponce.", efecto: (s) => tr(s, { estado: "HECHO", confirmar: false }) },
  // ── 2. Stock y series ──
  { at: 20000, objetivo: "nav-reportes", clic: true, texto: "¿Qué tiene cada técnico? Reportes → Stock.", efecto: (s) => tr(s, { menuReportes: true }) },
  { at: 21500, objetivo: "menu-stock", clic: true, efecto: (s) => ({ ...tr(s, { menuReportes: false }), pantalla: "centros" }) },
  { at: 23200, objetivo: "card-yola", clic: true, texto: "Cada cuadrilla tiene su propio almacén dentro de su zona.", efecto: (s) => ({ ...s, centrosActiva: "Yola Ponce" }) },
  { at: 24300, efecto: (s) => ({ ...s, pantalla: "stock" }) },
  { at: 25300, objetivo: "fila-rj45", texto: "Ahí están los 10 conectores RJ45 que acaban de llegar: ahora tiene 40 disponibles.", efecto: (s) => ({ ...s, stockResaltar: "DM-RJ45" }) },
  { at: 28000, objetivo: "por-serie", clic: true, texto: "Por Serie: el número de serie de cada equipo que lleva el técnico.", efecto: (s) => ({ ...s, porSerie: true, stockResaltar: undefined }) },
  { at: 30000, objetivo: "fila-serie" },
  // ── 3. Liquidación en el celular ──
  { at: 32000, texto: "En campo, el técnico abre sus SOT en el celular. Logística ya las cargó desde Excel.", efecto: (s) => ({ ...s, pantalla: "misSot" }) },
  { at: 33000, objetivo: "sot-70010003", clic: true, efecto: (s) => ({ ...s, tocada: true }) },
  { at: 34300, efecto: (s) => ({ ...s, pantalla: "sotMovil" }) },
  { at: 35000, objetivo: "servicio", clic: true, texto: "Llena el acta: tipo de servicio, fecha y número de acta.", efecto: (s) => sot(s, { servicio: true, resaltar: "servicio" }) },
  { at: 36300, efecto: (s) => sot(s, { ancla: "acta", resaltar: undefined }) },
  { at: 37000, objetivo: "acta", clic: true, efecto: (s) => sot(s, { acta: true, resaltar: "acta" }) },
  { at: 38300, texto: "Añade lo que instaló…", efecto: (s) => sot(s, { ancla: "sec-inst", resaltar: undefined }) },
  { at: 39300, objetivo: "m-anadir", clic: true, efecto: (s) => sot(s, { comboInst: "cable" }) },
  { at: 40500, objetivo: "op-cable", clic: true, efecto: (s) => sot(s, { comboInst: undefined, inst: 1 }) },
  { at: 41500, objetivo: "m-anadir", clic: true, efecto: (s) => sot(s, { comboInst: "rj45" }) },
  { at: 42600, objetivo: "op-rj45", clic: true, efecto: (s) => sot(s, { comboInst: undefined, inst: 2 }) },
  { at: 43600, objetivo: "m-anadir", clic: true, efecto: (s) => sot(s, { comboInst: "ont" }) },
  { at: 44700, objetivo: "op-ont", clic: true, texto: "…con la serie exacta de cada equipo, elegida de su propio stock.", efecto: (s) => sot(s, { comboInst: undefined, inst: 3 }) },
  { at: 45900, objetivo: "m-series", clic: true, efecto: (s) => sot(s, { dlgSeries: true }) },
  { at: 47100, objetivo: "serie-0005", clic: true, efecto: (s) => sot(s, { serieMarcada: true }) },
  { at: 48200, objetivo: "series-aceptar", clic: true, efecto: (s) => sot(s, { dlgSeries: false, serieOk: true }) },
  { at: 49500, texto: "Y registra el equipo que retiró al cliente, con su serie.", efecto: (s) => sot(s, { ancla: "sec-ret" }) },
  { at: 50500, objetivo: "m-retiro", clic: true, efecto: (s) => sot(s, { retiro: true }) },
  { at: 51700, objetivo: "m-serie", clic: true, efecto: (s, t) => ({ ...sot(s, { serieRetiro: "" }), tecleo: t }) },
  { at: 53400, objetivo: "m-serie-mas", clic: true, efecto: (s) => ({ ...sot(s, { chipRetiro: true, serieRetiro: undefined }), tecleo: undefined }) },
  { at: 54800, texto: "Lo envía a aprobación.", efecto: (s) => sot(s, { ancla: undefined }) },
  { at: 55800, objetivo: "m-enviar", clic: true, efecto: (s) => sot(s, { confirmar: true }) },
  { at: 57300, objetivo: "m-confirmar", clic: true, texto: "Enviada: su material queda reservado y ya no puede editarla.", efecto: (s) => sot(s, { confirmar: false, estado: "LISTA" }) },
  // ── 4. Logística valida ──
  { at: 59500, texto: "Logística revisa la SOT contra el acta física…", efecto: (s) => ({ ...sot(s, { ancla: undefined }), pantalla: "sotLog" }) },
  { at: 61000, efecto: (s) => sot(s, { ancla: "sec-inst" }) },
  { at: 62000, objetivo: "cant-cable", clic: true, texto: "…y corrige lo que no cuadra: el acta dice 40 m de cable, no 45.", efecto: (s) => sot(s, { cable: 40, resaltar: "cant-cable" }) },
  { at: 64000, efecto: (s) => sot(s, { ancla: undefined, resaltar: undefined }) },
  { at: 65000, objetivo: "obs", clic: true, texto: "Deja anotado el motivo de la corrección.", efecto: (s) => sot(s, { obs: true, resaltar: "obs" }) },
  { at: 66700, objetivo: "d-validar", clic: true, texto: "Valida la liquidación.", efecto: (s) => sot(s, { confirmar: true, resaltar: undefined }) },
  { at: 68300, objetivo: "d-confirmar", clic: true, texto: "Listo: lo instalado sale del almacén de Yola y lo retirado entra a su ubicación RETIRO.", efecto: (s) => sot(s, { confirmar: false, estado: "LIQUIDADA" }) },
];

/** Estado de las pantallas en el instante t: se aplican en orden los efectos ya ocurridos. */
function estadoEn(t: number): Estado {
  let s = INICIAL;
  for (const p of PASOS) {
    const cuando = p.at + (p.clic ? MOVER : 0);
    if (cuando > t) continue;
    if (p.efecto) s = p.efecto(s, cuando);
  }
  if (s.tecleo !== undefined) s = sot(s, { serieRetiro: SERIE_RETIRO.slice(0, Math.floor((t - s.tecleo) / 85)) });
  return s;
}

const TITULO: Record<Pantalla, string> = {
  transferencia: "Transferencias", centros: "Stock", stock: "Stock", misSot: "Celular del técnico", sotMovil: "Celular del técnico", sotLog: "Liquidaciones",
};
const reloj = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

export function Tutoriales({ className }: { className?: string }) {
  const [t, setT] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(true);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const barra = useRef<HTMLDivElement>(null);

  // Solo se reproduce a la vista; con "reducir movimiento" empieza en pausa mostrando el final
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia del sistema, solo se lee en el navegador
      setReproduciendo(false);
      setT(DURACION - 1);
    }
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!reproduciendo || !visible) return;
    const id = setInterval(() => setT((x) => (x + TICK < DURACION ? x + TICK : 0)), TICK);
    return () => clearInterval(id);
  }, [reproduciendo, visible]);

  const s = useMemo(() => estadoEn(t), [t]);
  const idx = PASOS.reduce((acc, p, i) => (p.at <= t ? i : acc), 0);
  const objetivo = [...PASOS.slice(0, idx + 1)].reverse().find((p) => p.objetivo)?.objetivo;
  const texto = [...PASOS.slice(0, idx + 1)].reverse().find((p) => p.texto)?.texto ?? "";
  const pasoClic = PASOS.findLast((p) => p.clic && t >= p.at + MOVER - 120 && t < p.at + MOVER + 450);
  const capitulo = CAPITULOS.reduce((acc, c, i) => (c.at <= t ? i : acc), 0);
  const movil = s.pantalla === "misSot" || s.pantalla === "sotMovil";

  // Lleva el cursor al elemento real de la réplica (se recalcula en cada fotograma: sigue al scroll y a los cambios)
  useLayoutEffect(() => {
    const raiz = lienzo.current, c = cursor.current;
    if (!raiz || !c || !objetivo) return;
    const el = raiz.querySelector<HTMLElement>(`[data-tut="${objetivo}"]`);
    if (!el) return;
    const r = raiz.getBoundingClientRect(), e = el.getBoundingClientRect();
    const escala = r.width / ANCHO || 1;
    const x = (e.left - r.left + Math.min(e.width / 2, 90)) / escala;
    const y = (e.top - r.top + e.height / 2) / escala;
    c.style.transform = `translate(${x}px, ${y}px)`;
  });

  const buscar = (ev: React.MouseEvent<HTMLDivElement>) => {
    const r = barra.current?.getBoundingClientRect();
    if (!r) return;
    setT(Math.max(0, Math.min(DURACION - 1, ((ev.clientX - r.left) / r.width) * DURACION)));
  };

  return (
    <div ref={ref} className={className}>
      <LienzoPintado className="px-3 py-6 sm:px-10 sm:py-10">
        <div className="mx-auto max-w-[1000px] overflow-hidden rounded-[10px] border border-black/40 bg-[#1b1a16] shadow-[0_30px_70px_-25px_rgba(0,0,0,0.7)]">
          <div className="relative flex h-8 items-center border-b border-white/[0.06] bg-[#1d1c18] px-3">
            <span className="flex gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/80" /><i className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/80" /><i className="h-2.5 w-2.5 rounded-full bg-[#28c840]/80" /></span>
            <span className="absolute inset-x-0 text-center text-[11px] text-white/50">{TITULO[s.pantalla]} — LEMCORP WMS</span>
          </div>
          <Escalar ancho={ANCHO} alto={ALTO}>
            <div ref={lienzo} inert className="relative h-full w-full select-none overflow-hidden bg-background">
              <div key={movil ? "movil" : s.pantalla === "sotLog" ? "log" : "escritorio"} className="h-full" style={{ animation: "auth-entrada .45s ease-out both" }}>
                {s.pantalla === "transferencia" && <PantallaTransferencia {...s.tr} />}
                {s.pantalla === "centros" && <PantallaCentros activa={s.centrosActiva} />}
                {s.pantalla === "stock" && <PantallaStock porSerie={s.porSerie} resaltar={s.stockResaltar} />}
                {movil && (
                  <div className="flex h-full items-center justify-center bg-[radial-gradient(70%_80%_at_50%_40%,#2a2820_0%,#14120b_70%)]">
                    <div className="h-[694px] w-[331px]">
                      <div className="origin-top-left" style={{ transform: "scale(0.8)" }}>
                        <Telefono>
                          {s.pantalla === "misSot" ? <PantallaMisSOT tocada={s.tocada} /> : <PantallaSOT movil s={s.sot} />}
                        </Telefono>
                      </div>
                    </div>
                  </div>
                )}
                {s.pantalla === "sotLog" && <PantallaSOT s={s.sot} />}
              </div>

              {/* Cursor: flecha en escritorio, toque en el celular */}
              <div ref={cursor} className="pointer-events-none absolute left-0 top-0 z-50 transition-transform duration-700 ease-[cubic-bezier(.45,0,.2,1)]" style={{ transform: `translate(${ANCHO / 2}px, ${ALTO / 2}px)` }}>
                {pasoClic && <span key={pasoClic.at} className="absolute -left-4 -top-4 h-8 w-8 rounded-full bg-white/50" style={{ animation: "tut-clic .5s ease-out both" }} />}
                {movil ? (
                  <span className={cn("absolute -left-3.5 -top-3.5 block h-7 w-7 rounded-full border-2 border-white/80 bg-white/25 shadow-[0_2px_8px_rgba(0,0,0,.5)] transition-transform duration-150", pasoClic && "scale-75")} />
                ) : (
                  <svg width="20" height="24" viewBox="0 0 18 22" className={cn("drop-shadow-[0_2px_4px_rgba(0,0,0,.6)] transition-transform duration-150", pasoClic && "scale-90")} aria-hidden="true">
                    <path d="M1 1 L1 17 L5.5 12.5 L8.5 20 L11.5 18.8 L8.6 11.5 L15 11.5 Z" fill="#fff" stroke="#111" strokeWidth="1.2" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            </div>
          </Escalar>
        </div>
      </LienzoPintado>

      {/* Subtítulo */}
      <p key={texto} className="auth-entrada mx-auto mt-5 min-h-[2.8em] max-w-[760px] text-center text-[15px] leading-snug text-[#d6d3cb]">{texto}</p>

      {/* Controles del vídeo */}
      <div className="mx-auto mt-2 max-w-[1000px]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => (t >= DURACION - 1 ? (setT(0), setReproduciendo(true)) : setReproduciendo((v) => !v))}
            aria-label={reproduciendo ? "Pausar vídeo" : "Reproducir vídeo"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#edecec] text-[#14120b] transition-colors hover:bg-white"
          >
            {t >= DURACION - 1 ? <RotateCcw className="h-3.5 w-3.5" /> : reproduciendo ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
          </button>
          <div
            ref={barra}
            onClick={buscar}
            role="slider"
            aria-label="Progreso del vídeo"
            aria-valuemin={0}
            aria-valuemax={Math.round(DURACION / 1000)}
            aria-valuenow={Math.round(t / 1000)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") setT((x) => Math.min(DURACION - 1, x + 5000));
              if (e.key === "ArrowLeft") setT((x) => Math.max(0, x - 5000));
            }}
            className="group flex h-6 flex-1 cursor-pointer items-center gap-[3px] outline-none"
          >
            {CAPITULOS.map((c, i) => {
              const fin = CAPITULOS[i + 1]?.at ?? DURACION;
              const avance = Math.max(0, Math.min(1, (t - c.at) / (fin - c.at)));
              return (
                <span key={c.at} className="relative h-[4px] overflow-hidden rounded-full bg-white/15 transition-[height] group-hover:h-[6px]" style={{ flex: fin - c.at }}>
                  <span className="absolute inset-y-0 left-0 rounded-full bg-[#edecec]" style={{ width: `${avance * 100}%` }} />
                </span>
              );
            })}
          </div>
          <span className="shrink-0 text-[12px] tabular-nums text-[#8b877e]">{reloj(t)} / {reloj(DURACION)}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CAPITULOS.map((c, i) => (
            <button
              key={c.at}
              type="button"
              onClick={() => { setT(c.at); setReproduciendo(true); }}
              className={cn("rounded-md px-3 py-2 text-left transition-colors", i === capitulo ? "bg-white/[0.08]" : "bg-white/[0.03] hover:bg-white/[0.06]")}
            >
              <span className="block text-[11px] tabular-nums text-[#6b6860]">{reloj(c.at)}</span>
              <span className={cn("block text-[12.5px] leading-snug", i === capitulo ? "text-[#edecec]" : "text-[#a19d94]")}>{c.titulo}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
