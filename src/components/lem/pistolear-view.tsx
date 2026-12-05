"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ScanLine,
  Trash2,
  Save,
  Check,
  X,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Cpu,
  Settings2,
  CircleDot,
  Pencil,
  Eye,
  Search,
  PackageSearch,
  Download,
  MapPin,
  Boxes,
  Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { normalizarNombre } from "@/lib/normalizar";
import { guardarPaquete, type GrupoPistoleo, type MacPistoleo } from "@/lib/pistoleo-recepcion";
import { useAuth } from "@/components/lem/auth-provider";
import { useDatos } from "@/lib/hooks/use-datos";
import {
  ESTADO_META,
  REGLAS_PREFIJO,
  CAMPOS_PISTOLEO_META,
  ORDEN_CAMPOS,
  type EstadoEquipo,
  type CampoPistoleo,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/lem/use-confirm";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import {
  Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem,
} from "@/components/ui/command";
import { speak } from "@/lib/tts";
import { motion, AnimatePresence } from "framer-motion";
import { useCountUp } from "@/lib/hooks/use-count-up";

const ICON_PROPS = { strokeWidth: 1.5 } as const;

// Sonido de error (beep) para rechazos al pistolear — usa Web Audio API (no MP3)
let audioCtx: AudioContext | null = null;
function playBeepError() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    // Si el contexto está suspendido (autoplay policy), reanudar
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    // Crear dos beeps cortos (estilo error de scanner)
    const now = audioCtx.currentTime;
    // Primer beep (agudo)
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.frequency.value = 880; // La5
    osc1.type = "square";
    gain1.gain.setValueAtTime(0.3, now);
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(now);
    osc1.stop(now + 0.15);
    // Segundo beep (grave) — medio segundo después
    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.frequency.value = 440; // La4
    osc2.type = "square";
    gain2.gain.setValueAtTime(0.3, now + 0.2);
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(now + 0.2);
    osc2.stop(now + 0.35);
  } catch {}
}

const ESTADOS: EstadoEquipo[] = ["disponible", "averiado", "en_retiro"];

interface FeedbackMsg {
  ok: boolean;
  text: string;
  ts: number;
}

function detectarModelo(serie: string): string | null {
  const s = serie.trim().toUpperCase();
  for (const r of REGLAS_PREFIJO) {
    if (s.startsWith(r.prefijo.toUpperCase())) return r.modelo;
  }
  return null;
}

function validarPrefijo(serie: string, prefijo: string): boolean {
  if (!prefijo.trim()) return true;  // sin prefijo = no validar
  return serie.trim().toUpperCase().startsWith(prefijo.trim().toUpperCase());
}

/** Series ya registradas en el sistema (en equipos) que coinciden con las del lote actual */
function detectarDuplicadosEnSistema(
  pistoleoFilas: { valores: string[] }[],
  equipos: { serie: string }[]
): string[] {
  const existentes = new Set(equipos.map((e) => e.serie.trim().toLowerCase()));
  const dups: string[] = [];
  for (const f of pistoleoFilas) {
    const s = (f.valores[0] ?? "").trim();
    if (s && existentes.has(s.toLowerCase())) dups.push(s);
  }
  return dups;
}

/** Series duplicadas dentro del mismo lote actual */
function detectarDuplicadosEnLote(pistoleoFilas: { valores: string[] }[]): string[] {
  const seen = new Set<string>();
  const dups: string[] = [];
  for (const f of pistoleoFilas) {
    const s = (f.valores[0] ?? "").trim().toLowerCase();
    if (!s) continue;
    if (seen.has(s)) dups.push(f.valores[0].trim());
    else seen.add(s);
  }
  return dups;
}

export function PistolearView() {
  const settings = useStore((s) => s.settings);
  const setSetting = useStore((s) => s.setSetting);
  const pistoleoModelo = useStore((s) => s.pistoleoModelo);
  const pistoleoEstado = useStore((s) => s.pistoleoEstado);
  const pistoleoUbicacion = useStore((s) => s.pistoleoUbicacion);
  const pistoleoFilas = useStore((s) => s.pistoleoFilas);
  const pistoleoModeloSeleccionado = useStore((s) => s.pistoleoModeloSeleccionado);
  const pistoleoCamposMarcados = useStore((s) => s.pistoleoCamposMarcados);
  const equipos = useStore((s) => s.equipos);
  const products = useStore((s) => s.products);
  const auth = useAuth();
  const catalogo = useDatos<{ ok: boolean; productos: { id: string; sku: string; nombre: string; categoria: string | null; requiereSerie: boolean; activo: boolean }[] }>(
    auth.usuario ? "/api/v1/productos" : null,
  );
  const findEquipmentBySerie = useStore((s) => s.findEquipmentBySerie);
  const setPistoleoConfig = useStore((s) => s.setPistoleoConfig);
  const addPistoleoFila = useStore((s) => s.addPistoleoFila);
  const updatePistoleoFila = useStore((s) => s.updatePistoleoFila);
  const deletePistoleoFila = useStore((s) => s.deletePistoleoFila);
  const clearPistoleoFilas = useStore((s) => s.clearPistoleoFilas);
  const confirmarPistoleo = useStore((s) => s.confirmarPistoleo);
  const exportarPistoleoExcel = useStore((s) => s.exportarPistoleoExcel);
  const { toast } = useToast();
  const { confirm, ConfirmDialog } = useConfirm();

  const [showConfig, setShowConfig] = useState(false);
  const [valor, setValor] = useState("");
  const [feedback, setFeedback] = useState<FeedbackMsg | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValores, setEditingValores] = useState<string[]>([]);
  const [editingModelo, setEditingModelo] = useState<string>("");
  const [showPreview, setShowPreview] = useState(false);
  const [nombreIngreso, setNombreIngreso] = useState("");
  /** Series ya registradas detectadas (para mostrar mensaje clickeable) */
  const [duplicadosSistema, setDuplicadosSistema] = useState<string[]>([]);
  /** Mostrar modal de detalle de duplicados */
  const [showDuplicadosModal, setShowDuplicadosModal] = useState(false);
  /** Resultado de la última confirmación */
  const [lastConfirmResult, setLastConfirmResult] = useState<{ ok: boolean; msg: string; duplicados?: string[] } | null>(null);
  /** Cuántas filas renderizar (paginación para listas grandes) */
  const [visibleCount, setVisibleCount] = useState(50);

  // Setter que actualiza el store (persiste al refrescar)
  const setModeloSeleccionado = (v: string) => setPistoleoConfig({ pistoleoModeloSeleccionado: v });
  const modeloSeleccionado = pistoleoModeloSeleccionado;

  // Campos marcados ordenados según ORDEN_CAMPOS (serie, mac, cmMac, mtaMac, ua)
  const camposMarcadosOrdenados = useMemo(() => {
    return ORDEN_CAMPOS.filter((c) => pistoleoCamposMarcados.includes(c));
  }, [pistoleoCamposMarcados]);

  // Count-up animado (estilo Apple/iOS) para los KPIs principales
  const escaneadasCount = useCountUp(pistoleoFilas.length);
  const enSistemaCount = useCountUp(equipos.length);

  // Toggle de un campo marcado
  const toggleCampoMarcado = (campo: CampoPistoleo) => {
    const actuales = pistoleoCamposMarcados.includes(campo)
      ? pistoleoCamposMarcados.filter((c) => c !== campo)
      : [...pistoleoCamposMarcados, campo];
    // No permitir quitar todos — al menos uno
    if (actuales.length === 0) return;
    setPistoleoConfig({ pistoleoCamposMarcados: actuales });
    setParcial([]);
  };

  const inputRef = useRef<HTMLInputElement>(null);

  // Derivar el campoMeta de los campos marcados
  const camposEsperados = camposMarcadosOrdenados.length;
  const [parcial, setParcial] = useState<string[]>([]);

  // Foco automático al input (solo cuando cambian los campos marcados)
  useEffect(() => {
    inputRef.current?.focus();
  }, [pistoleoCamposMarcados]);

  // Detectar duplicados en sistema — con debounce de 500ms para no bloquear el escaneo rápido
  useEffect(() => {
    const timer = setTimeout(() => {
      const dups = detectarDuplicadosEnSistema(pistoleoFilas, equipos);
      setDuplicadosSistema(dups);
    }, 500);
    return () => clearTimeout(timer);
  }, [pistoleoFilas, equipos]);

  // Duplicados dentro del lote
  const duplicadosEnLote = useMemo(() => detectarDuplicadosEnLote(pistoleoFilas), [pistoleoFilas]);

  const pushFeedback = (ok: boolean, text: string) => {
    // Sonar beep de error si es un rechazo (ok=false)
    if (!ok) playBeepError();
    setFeedback({ ok, text, ts: Date.now() });
  };

  const handleScan = (raw: string) => {
    const v = raw.trim();
    if (!v) return;

    // OBLIGATORIO: debe haber un equipo del inventario seleccionado
    if (!modeloSeleccionado) {
      const msg = "Falta seleccionar el equipo del inventario antes de pistolear.";
      pushFeedback(false, msg);
      // Voz de Alana (mujer) diciendo el error
      if (false) speak(msg);
      setValor("");
      return;
    }

    // Límite de 1000 series por lote
    if (pistoleoFilas.length >= 1000) {
      pushFeedback(false, "Límite alcanzado: 1000 series por lote. Guarda primero.");
      setValor("");
      return;
    }

    const idxEnFila = parcial.length;
    const esSerie = idxEnFila === 0;
    const campoActual = camposMarcadosOrdenados[idxEnFila];

    // === DETECTAR DUPLICADO EN LA MISMA LECTURA ===
    if (parcial.some((valor) => valor.toUpperCase() === v.toUpperCase())) {
      pushFeedback(false, `Rechazada: "${v}" repetida en esta lectura (¿doble escaneo?)`);
      setValor("");
      return;
    }

    // === DETECTAR DUPLICADO EN TODA LA SESIÓN (cualquier campo de cualquier fila) ===
    // Serie, MAC, CM MAC, MTA MAC, UA — NADA se puede repetir, como un DNI
    const yaEnSesion = pistoleoFilas.some((f) =>
      f.valores.some((valor) => valor?.toUpperCase() === v.toUpperCase())
    );
    if (yaEnSesion) {
      pushFeedback(false, `Rechazada: "${v}" ya fue capturada en esta sesión (serie, MAC o UA repetida)`);
      setValor("");
      return;
    }

    // === DETECTAR DUPLICADO EN EL SISTEMA (cualquier campo de cualquier equipo) ===
    // Verificar contra serie, mac, cmMac, mtaMac, ua de TODOS los equipos existentes
    const existeEnSistema = equipos.some((e) =>
      [e.serie, e.mac, e.cmMac, e.mtaMac, e.ua].some(
        (field) => field && field.trim().toUpperCase() === v.toUpperCase()
      )
    );
    if (existeEnSistema) {
      pushFeedback(false, `Rechazada: "${v}" ya existe en el sistema (serie, MAC o UA ya registrada)`);
      setValor("");
      return;
    }

    // Validar prefijo solo si está activado y el primer campo marcado es "serie"
    const primerCampoEsSerie = camposMarcadosOrdenados[0] === "serie";
    if (esSerie && primerCampoEsSerie && settings.pistoleoPrefijoEnabled && settings.pistoleoPrefijo && !validarPrefijo(v, settings.pistoleoPrefijo)) {
      pushFeedback(false, `Rechazada: no empieza con ${settings.pistoleoPrefijo}`);
      setValor("");
      return;
    }

    const nuevosParcial = [...parcial, v];
    setParcial(nuevosParcial);
    setValor("");

    if (nuevosParcial.length >= camposEsperados) {
      addPistoleoFila(nuevosParcial, modeloSeleccionado || undefined, camposMarcadosOrdenados);
      setParcial([]);
      const modeloDetectado = modeloSeleccionado
        || pistoleoModelo.trim()
        || detectarModelo(v)
        || "SIN MODELO";
      pushFeedback(true, `Aceptada · ${v} → ${modeloDetectado}`);
    } else {
      // Mostrar qué campo se acaba de escanear + su valor
      const campoRecienEscaneado = CAMPOS_PISTOLEO_META[campoActual].label;
      const siguienteCampo = CAMPOS_PISTOLEO_META[camposMarcadosOrdenados[nuevosParcial.length]].label;
      pushFeedback(true, `${campoRecienEscaneado}: ${v} — ahora escanea ${siguienteCampo}…`);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleScan(valor);
    } else if (e.key === "Escape" && parcial.length > 0) {
      setParcial([]);
      setValor("");
      pushFeedback(false, "Lectura parcial cancelada");
    }
  };

  const handleConfirmarReal = () => {
    const r = confirmarPistoleo(nombreIngreso.trim() || undefined);
    setLastConfirmResult({ ok: r.ok, msg: r.msg, duplicados: r.duplicados });
    if (r.ok) {
      toast({ title: "Series guardadas", description: nombreIngreso.trim() ? `${r.msg} · Ingreso: "${nombreIngreso.trim()}"` : r.msg });
      pushFeedback(true, r.msg);
      setShowPreview(false);
      setNombreIngreso("");
      if (r.duplicados && r.duplicados.length > 0) {
        // Mostrar toast de advertencia con acción de ver detalle
        toast({
          title: `${r.duplicados.length} serie(s) ya estaban registradas`,
          description: "Toca el mensaje de abajo para ver el detalle.",
        });
      }
    } else {
      toast({ title: "Sin guardar", description: r.msg, variant: "destructive" });
      pushFeedback(false, r.msg);
      setShowPreview(false);
      if (r.duplicados && r.duplicados.length > 0) {
        setShowDuplicadosModal(true);
      }
    }
  };

  // "Subir al sistema": arma la recepción con lo pistoleado (producto + series) y la abre lista para confirmar.
  const router = useRouter();
  const subirAlSistema = () => {
    if (pistoleoFilas.length === 0) return;
    const catalogoNuevo = catalogo.datos?.productos;
    if (!catalogoNuevo) { toast({ title: "Espera un momento", description: "Aún se está cargando el catálogo de productos.", variant: "destructive" }); return; }
    const porNombre = new Map(catalogoNuevo.filter((p) => p.activo).map((p) => [normalizarNombre(p.nombre), p]));
    const grupos = new Map<string, GrupoPistoleo>();
    const macs: MacPistoleo[] = [];
    const sinProducto = new Set<string>();
    const sinSerie = new Set<string>();
    const vistas = new Set<string>();
    const repetidas: string[] = [];
    for (const f of [...pistoleoFilas].reverse()) { // en el orden en que se pistolearon
      const campos = f.camposMarcados?.length ? f.camposMarcados : camposMarcadosOrdenados;
      const val = (c: string) => { const i = campos.indexOf(c); return i >= 0 ? f.valores[i]?.trim() || undefined : undefined; };
      const serie = val("serie") ?? f.valores[0]?.trim();
      if (!serie) continue;
      const nombre = f.modeloSeleccionado || modeloSeleccionado;
      const prod = nombre ? porNombre.get(normalizarNombre(nombre)) : undefined;
      if (!prod) { sinProducto.add(nombre || "(sin equipo elegido)"); continue; }
      if (!prod.requiereSerie) { sinSerie.add(prod.nombre); continue; }
      if (vistas.has(serie.toUpperCase())) { repetidas.push(serie); continue; }
      vistas.add(serie.toUpperCase());
      const g = grupos.get(prod.id) ?? { productoId: prod.id, nombre: prod.nombre, series: [] };
      g.series.push(serie);
      grupos.set(prod.id, g);
      const m: MacPistoleo = { serie, mac: val("mac"), cmMac: val("cmMac"), mtaMac: val("mtaMac"), ua: val("ua") };
      if (m.mac || m.cmMac || m.mtaMac || m.ua) macs.push(m);
    }
    if (sinProducto.size) {
      toast({ title: "Hay equipos que no están en Productos", description: `${[...sinProducto].slice(0, 3).join(", ")}: créalos primero en Maestros → Productos (o corrige el equipo de esas filas).`, variant: "destructive" });
      return;
    }
    if (sinSerie.size) {
      toast({ title: "Producto sin series", description: `${[...sinSerie].slice(0, 3).join(", ")} no está marcado como "lleva serie" en Maestros → Productos.`, variant: "destructive" });
      return;
    }
    if (repetidas.length) {
      toast({ title: "Series repetidas", description: `${repetidas.slice(0, 3).join(", ")}: bórralas de la lista antes de subir.`, variant: "destructive" });
      return;
    }
    if (!guardarPaquete({ creado: Date.now(), grupos: [...grupos.values()], macs, filaIds: pistoleoFilas.map((f) => f.id) })) {
      toast({ title: "No se pudo preparar la recepción", description: "Tu navegador no permite guardar datos temporales. Usa Descargar Excel.", variant: "destructive" });
      return;
    }
    router.push("/recepciones/nuevo?desde=pistolear");
  };

  const handleClear = async () => {
    if (pistoleoFilas.length === 0) return;
    const ok = await confirm({
      title: "Descartar captura",
      description: `¿Seguro que quieres descartar las ${pistoleoFilas.length} serie(s) capturadas?`,
      details: "Esta acción no se puede deshacer. Las series se borrarán de la pantalla (pero no del sistema si ya fueron guardadas).",
      critical: true,
    });
    if (!ok) return;
    clearPistoleoFilas();
    toast({ title: "Captura descartada" });
  };

  const startEdit = (id: string, valores: string[], modeloSel?: string) => {
    setEditingId(id);
    setEditingValores([...valores, ...Array(Math.max(0, camposEsperados - valores.length)).fill("")]);
    setEditingModelo(modeloSel ?? "");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingValores([]);
    setEditingModelo("");
  };

  const saveEdit = () => {
    if (!editingId) return;
    const trimmed = editingValores.map((v) => v.trim());
    if (!trimmed[0]) {
      toast({ title: "La serie no puede estar vacía", variant: "destructive" });
      return;
    }
    updatePistoleoFila(editingId, trimmed, editingModelo || undefined);
    setEditingId(null);
    setEditingValores([]);
    setEditingModelo("");
    toast({ title: "Fila actualizada" });
  };

  const hayParcial = parcial.length > 0;
  const feedbackVisible = feedback && Date.now() - feedback.ts < 4000;

  // Todos los campos usados en todas las filas (unión) — para headers de tabla
  const camposTabla = useMemo(() => {
    const todos = new Set<string>(camposMarcadosOrdenados);
    for (const f of pistoleoFilas) {
      if (f.camposMarcados && f.camposMarcados.length > 0) {
        for (const c of f.camposMarcados) todos.add(c);
      }
    }
    return ORDEN_CAMPOS.filter((c) => todos.has(c));
  }, [pistoleoFilas, camposMarcadosOrdenados]);

  // Auto-ocultar feedback después de 4 segundos
  useEffect(() => {
    if (!feedback) return;
    const id = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(id);
  }, [feedback]);

  // Set de series existentes para lookup O(1) (evita O(n²) en render de tabla)
  const seriesExistentesSet = useMemo(() => {
    const set = new Set<string>();
    for (const e of equipos) {
      const s = e.serie.trim().toLowerCase();
      if (s) set.add(s);
    }
    return set;
  }, [equipos]);

  // Set de duplicados en lote para lookup O(1)
  const duplicadosEnLoteSet = useMemo(() => {
    const set = new Set<string>();
    for (const d of duplicadosEnLote) set.add(d.toUpperCase());
    return set;
  }, [duplicadosEnLote]);

  // Filas visibles (paginación para listas grandes)
  const filasVisibles = useMemo(
    () => pistoleoFilas.slice(0, visibleCount),
    [pistoleoFilas, visibleCount]
  );
  const hayMasFilas = pistoleoFilas.length > visibleCount;

  // Catálogo de productos para seleccionar el equipo/modelo: el catálogo de Productos (sistema nuevo) de la empresa
  // de la sesión; primero los que requieren serie. Sin sesión del sistema nuevo se usa el catálogo anterior.
  const productosUnicos = useMemo(() => {
    const fuente = catalogo.datos?.productos
      ? catalogo.datos.productos
          .filter((p) => p.activo)
          .sort((a, b) => Number(b.requiereSerie) - Number(a.requiereSerie) || a.nombre.localeCompare(b.nombre, "es"))
          .map((p) => ({ id: p.id, name: p.nombre, sku: p.sku, categoria: p.categoria ?? undefined }))
      : products;
    const set = new Set<string>();
    return fuente.filter((p) => {
      const key = p.name.trim().toLowerCase();
      if (set.has(key)) return false;
      set.add(key);
      return true;
    });
  }, [products, catalogo.datos]);

  return (
    <div className="select-text px-6 py-4 anim-fade-in">
      {/* Header */}
      <header className="anim-slide-up mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {pistoleoFilas.length} series escaneadas · {equipos.length} en sistema
          </p>
          <h1 className="text-[20px] font-semibold text-[28px] tracking-tight text-foreground sm:text-[32px]">Pistolear</h1>
        </div>
        <motion.div
          whileTap={{ scale: 0.97 }}
          transition={{ type: "spring", stiffness: 300, damping: 15 }}
          className="inline-flex"
        >
          <Button
            variant="outline"
            onClick={() => setShowConfig((v) => !v)}
            className="h-9 rounded-lg border-border bg-background px-3.5 text-[13px] font-medium hover:bg-muted"
          >
            <Settings2 className="mr-1.5 h-4 w-4" {...ICON_PROPS} />
            {showConfig ? "Ocultar" : "Configuración"}
            {showConfig
              ? <ChevronDown className="ml-1 h-3.5 w-3.5" {...ICON_PROPS} />
              : <ChevronRight className="ml-1 h-3.5 w-3.5" {...ICON_PROPS} />}
          </Button>
        </motion.div>
      </header>

      {/* Layout 2 columnas en desktop */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* COLUMNA IZQUIERDA (2/3) — Área de escaneo */}
        <div className="lg:col-span-2 space-y-3">
          {/* Input GRANDE y prominente */}
          <div className="anim-slide-up">
            <div className="relative">
              <ScanLine className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" {...ICON_PROPS} />
              <input
                ref={inputRef}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={
                  hayParcial
                    ? CAMPOS_PISTOLEO_META[camposMarcadosOrdenados[parcial.length]].label
                    : CAMPOS_PISTOLEO_META[camposMarcadosOrdenados[0]]?.label ?? "Serie"
                }
                className="h-16 w-full rounded-lg border-transparent bg-muted/20 pl-11 pr-3 text-center font-mono text-[18px] font-medium tracking-wider text-foreground outline-none transition-colors focus:border-foreground focus:bg-muted/10"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            {/* Preview en vivo: qué llevo escaneado hasta ahora */}
            {hayParcial && (
              <div className="mt-3 rounded-lg bg-muted/20 p-3">
                <div className="flex flex-wrap gap-2">
                  {camposMarcadosOrdenados.map((c, idx) => {
                    const val = parcial[idx];
                    const escaneado = val !== undefined && val !== "";
                    const esActual = idx === parcial.length;
                    return (
                      <div
                        key={c}
                        className={cn(
                          "flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px]",
                          escaneado
                            ? "border-foreground bg-foreground text-background"
                            : esActual
                              ? "border-foreground/40 bg-background text-foreground"
                              : "border-border bg-background text-muted-foreground"
                        )}
                      >
                        <span className="text-[10px] font-medium uppercase tracking-wide opacity-70">
                          {CAMPOS_PISTOLEO_META[c].short}
                        </span>
                        {escaneado ? (
                          <span className="font-mono font-medium">{val}</span>
                        ) : esActual ? (
                          <span className="opacity-60">···</span>
                        ) : (
                          <span className="opacity-40">—</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Live feedback */}
            <div className="mt-2 h-5">
              <AnimatePresence>
                {feedbackVisible && feedback && (
                  <motion.div
                    key={feedback.ts}
                    initial={{ opacity: 0, y: -20, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -20, scale: 0.95 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[12px] font-medium",
                      feedback.ok ? "text-foreground" : "text-destructive"
                    )}
                  >
                    {feedback.ok
                      ? <Check className="h-3.5 w-3.5" {...ICON_PROPS} />
                      : <AlertCircle className="h-3.5 w-3.5" {...ICON_PROPS} />}
                    {feedback.text}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Tabla de capturas */}
          <div className="anim-slide-up overflow-hidden rounded-lg bg-card">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {pistoleoFilas.length}
              </span>
            </div>
            {pistoleoFilas.length === 0 ? (
              <div className="px-4 py-16 text-center text-[13px] text-muted-foreground">
                —
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto scroll-thin">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-background">
                    <tr className="border-b border-border/30 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2.5 font-medium">#</th>
                      {camposTabla.map((c) => (
                        <th key={c} className="px-3 py-2.5 font-medium">{CAMPOS_PISTOLEO_META[c].label}</th>
                      ))}
                      <th className="px-3 py-2.5 font-medium">Modelo</th>
                      <th className="px-3 py-2.5 font-medium">Hora</th>
                      <th className="px-3 py-2.5"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/30">
                    <AnimatePresence>
                    {filasVisibles.map((f, i) => {
                      // Campos de ESTA fila (no los globales)
                      const camposFila = (f.camposMarcados && f.camposMarcados.length > 0)
                        ? f.camposMarcados
                        : camposMarcadosOrdenados;
                      const camposOrdenFila = ORDEN_CAMPOS.filter((c) => camposFila.includes(c as any));
                      const idxFila = (campo: string) => camposOrdenFila.indexOf(campo);
                      // Mapear valores por campo de esta fila
                      const valoresPorCampo: Record<string, string> = {};
                      camposTabla.forEach((c) => {
                        const idx = idxFila(c);
                        valoresPorCampo[c] = idx >= 0 ? (f.valores[idx] ?? "") : "";
                      });
                      const serie = valoresPorCampo.serie ?? "";
                      const modeloDetectado =
                        f.modeloSeleccionado?.trim()
                        || pistoleoModelo.trim()
                        || detectarModelo(serie)
                        || "SIN MODELO";
                      const yaEnSistema = seriesExistentesSet.has(serie.trim().toLowerCase());
                      const dupEnLote = duplicadosEnLoteSet.has(serie.toUpperCase());

                      if (editingId === f.id) {
                        return (
                          <motion.tr
                            key={f.id}
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 20 }}
                            transition={{ duration: 0.25, ease: [0.34, 1.56, 0.64, 1] }}
                            layout
                            className="bg-muted/40"
                          >
                            <td className="px-3 py-2.5 text-[11px] tabular-nums text-muted-foreground">{i + 1}</td>
                            {camposTabla.map((c, idx) => {
                              const idxF = idxFila(c);
                              return (
                                <td key={c} className="px-3 py-2.5">
                                  <Input
                                    value={editingValores[idxF >= 0 ? idxF : idx] ?? ""}
                                    onChange={(e) => {
                                      const next = [...editingValores];
                                      next[idxF >= 0 ? idxF : idx] = e.target.value;
                                      setEditingValores(next);
                                    }}
                                    className="h-8 rounded-lg border-border bg-background font-mono text-[12px]"
                                    autoFocus={idx === 0}
                                  />
                                </td>
                              );
                            })}
                            <td className="px-3 py-2.5">
                              <select
                                value={editingModelo}
                                onChange={(e) => setEditingModelo(e.target.value)}
                                className="h-8 w-full rounded-lg bg-background px-2 text-[11px] font-medium text-foreground outline-none focus:border-foreground"
                              >
                                <option value="">Autodetectar</option>
                                {productosUnicos.map((p) => (
                                  <option key={p.id} value={p.name}>{p.name}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2.5 text-[11px] tabular-nums text-muted-foreground">
                              {new Date(f.timestamp).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1">
                                <motion.button
                                  whileTap={{ scale: 0.9 }}
                                  transition={{ type: "spring", stiffness: 300, damping: 15 }}
                                  onClick={saveEdit}
                                  className="press rounded-lg p-1.5 text-foreground hover:bg-muted"
                                  title="Guardar"
                                >
                                  <Check className="h-3.5 w-3.5" {...ICON_PROPS} />
                                </motion.button>
                                <motion.button
                                  whileTap={{ scale: 0.9 }}
                                  transition={{ type: "spring", stiffness: 300, damping: 15 }}
                                  onClick={cancelEdit}
                                  className="press rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  title="Cancelar"
                                >
                                  <X className="h-3.5 w-3.5" {...ICON_PROPS} />
                                </motion.button>
                              </div>
                            </td>
                          </motion.tr>
                        );
                      }

                      return (
                        <motion.tr
                          key={f.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                          transition={{ duration: 0.25, ease: [0.34, 1.56, 0.64, 1] }}
                          layout
                          className="group transition-colors hover:bg-muted/40"
                        >
                          <td className="px-3 py-2.5 text-[11px] tabular-nums text-muted-foreground">{i + 1}</td>
                          {camposTabla.map((c) => {
                            const valor = valoresPorCampo[c] ?? "";
                            const esSerie = c === "serie";
                            const showBadge = esSerie && (yaEnSistema || (dupEnLote && !yaEnSistema));
                            return (
                              <td key={c} className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[12px] font-medium text-foreground">
                                    {valor || <span className="text-muted-foreground/40">—</span>}
                                  </span>
                                  {showBadge && yaEnSistema && (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground"
                                      title="Ya registrada en el sistema"
                                    >
                                      <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
                                      registrada
                                    </span>
                                  )}
                                  {showBadge && dupEnLote && !yaEnSistema && (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-muted-foreground"
                                      title="Repetida en este lote"
                                    >
                                      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                                      repetida
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-foreground">
                              <Cpu className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
                              {modeloDetectado}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] tabular-nums text-muted-foreground">
                            {new Date(f.timestamp).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                              <motion.button
                                whileTap={{ scale: 0.9 }}
                                transition={{ type: "spring", stiffness: 300, damping: 15 }}
                                onClick={() => startEdit(f.id, f.valores, f.modeloSeleccionado)}
                                className="press rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                title="Editar"
                              >
                                <Pencil className="h-3.5 w-3.5" {...ICON_PROPS} />
                              </motion.button>
                              <motion.button
                                whileTap={{ scale: 0.9 }}
                                transition={{ type: "spring", stiffness: 300, damping: 15 }}
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: "Eliminar serie",
                                    description: `¿Eliminar la serie "${f.valores[0] ?? ""}" de la captura?`,
                                  });
                                  if (ok) deletePistoleoFila(f.id);
                                }}
                                className="press rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                title="Eliminar"
                              >
                                <Trash2 className="h-3.5 w-3.5" {...ICON_PROPS} />
                              </motion.button>
                            </div>
                          </td>
                        </motion.tr>
                      );
                    })}
                    </AnimatePresence>
                  </tbody>
                </table>
                {hayMasFilas && (
                  <div className="border-t border-border px-4 py-3 text-center">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: "spring", stiffness: 300, damping: 15 }}
                      onClick={() => setVisibleCount((c) => c + 50)}
                      className="press rounded-lg bg-background px-4 py-2 text-[12px] font-medium text-foreground hover:bg-muted"
                    >
                      Cargar más
                    </motion.button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Banner: series ya registradas en el sistema (clickeable) */}
          {duplicadosSistema.length > 0 && (
            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={{ type: "spring", stiffness: 300, damping: 15 }}
              onClick={() => setShowDuplicadosModal(true)}
              className="press anim-fade-in flex w-full items-center gap-2.5 rounded-lg bg-muted/30 px-3 py-2.5 text-left transition-colors hover:bg-muted"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-muted-foreground" {...ICON_PROPS} />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-foreground">
                  {duplicadosSistema.length} ya registradas
                </p>
              </div>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" {...ICON_PROPS} />
            </motion.button>
          )}

          {/* Banner: duplicados dentro del lote actual */}
          {duplicadosEnLote.length > 0 && (
            <div className="anim-fade-in flex items-center gap-2.5 rounded-lg bg-muted/30 px-3 py-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-muted-foreground" {...ICON_PROPS} />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-foreground">
                  {duplicadosEnLote.length} repetida(s)
                </p>
              </div>
            </div>
          )}

          {/* Aviso de límite */}
          {pistoleoFilas.length >= 900 && (
            <div className="flex items-center gap-2 rounded-lg bg-muted/30 px-3 py-2.5 text-[12px] text-muted-foreground">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" {...ICON_PROPS} />
              <span>{pistoleoFilas.length}/1000</span>
            </div>
          )}

          {/* Acciones — sticky bottom de la columna izquierda */}
          <div className="sticky bottom-0 flex flex-wrap items-center gap-2 bg-background/80 pt-3 backdrop-blur-sm">
            <motion.div
              whileTap={{ scale: 0.97 }}
              transition={{ type: "spring", stiffness: 300, damping: 15 }}
              className="inline-flex"
            >
              {/* Pistolear no guarda en el stock: "Subir al sistema" abre una Recepción con todo ya puesto, solo para confirmar. */}
              <Button
                onClick={subirAlSistema}
                disabled={pistoleoFilas.length === 0}
                className="h-9 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              >
                <Upload className="mr-1.5 h-4 w-4" {...ICON_PROPS} /> Subir al sistema ({pistoleoFilas.length})
              </Button>
            </motion.div>
            <motion.div
              whileTap={{ scale: 0.97 }}
              transition={{ type: "spring", stiffness: 300, damping: 15 }}
              className="inline-flex"
            >
              <Button
                variant="outline"
                onClick={() => {
                  if (pistoleoFilas.length === 0) {
                    toast({ title: "No hay series para exportar", variant: "destructive" });
                    return;
                  }
                  exportarPistoleoExcel({ empresa: auth.usuario?.empresaNombre, usuario: auth.usuario?.nombre });
                  toast({ title: "Excel generado", description: `${pistoleoFilas.length} serie(s) exportadas. Para ingresarlas al stock, pégalas en una recepción.` });
                }}
                disabled={pistoleoFilas.length === 0}
                className="h-9 rounded-lg border-border bg-background px-3.5 text-[13px] font-medium hover:bg-muted disabled:opacity-40"
              >
                <Download className="mr-1.5 h-4 w-4" {...ICON_PROPS} /> Descargar Excel ({pistoleoFilas.length})
              </Button>
            </motion.div>
            <motion.div
              whileTap={{ scale: 0.97 }}
              transition={{ type: "spring", stiffness: 300, damping: 15 }}
              className="inline-flex"
            >
              <Button
                variant="outline"
                onClick={handleClear}
                disabled={pistoleoFilas.length === 0}
                className="h-9 rounded-lg border-border bg-background px-3.5 text-[13px] font-medium hover:bg-muted disabled:opacity-40"
              >
                <Trash2 className="mr-1.5 h-4 w-4" {...ICON_PROPS} /> Descartar
              </Button>
            </motion.div>
            <p className="basis-full text-[11.5px] text-muted-foreground">
              Cuando termines de pistolear, pulsa <b>Subir al sistema</b>: se abre una recepción con los equipos y sus series ya puestos, solo para confirmar.
            </p>
          </div>
        </div>

        {/* COLUMNA DERECHA (1/3) — Configuración y KPIs */}
        <div className="space-y-3">
          {/* KPIs en grid 2x2 */}
          <div className="grid grid-cols-2 gap-2">
            {/* KPI 1: Series escaneadas (este lote) */}
            <motion.div
              whileHover={{ scale: 1.02 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="press-card anim-slide-up rounded-lg bg-muted/20 p-2.5 text-card-foreground"
              style={{ animationDelay: "0ms" }}
            >
              <div className="flex items-center gap-1.5">
                <ScanLine className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Escaneadas
                </p>
              </div>
              <p className="mt-0.5 text-xl font-bold tabular tabular-nums text-foreground">
                {escaneadasCount}
              </p>
            </motion.div>

            {/* KPI 2: Estado de destino seleccionado */}
            <motion.div
              whileHover={{ scale: 1.02 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="press-card anim-slide-up rounded-lg bg-muted/20 p-2.5 text-card-foreground"
              style={{ animationDelay: "60ms" }}
            >
              <div className="flex items-center gap-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Estado
                </p>
                {pistoleoEstado === "averiado" && (
                  <span className="anim-pulse-dot h-2 w-2 rounded-full bg-destructive" />
                )}
              </div>
              <p className="mt-0.5 text-[13px] font-semibold text-foreground">
                {ESTADO_META[pistoleoEstado].label}
              </p>
            </motion.div>

            {/* KPI 3: Ubicación de guardado */}
            <motion.div
              whileHover={{ scale: 1.02 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="press-card anim-slide-up rounded-lg bg-muted/20 p-2.5 text-card-foreground"
              style={{ animationDelay: "120ms" }}
            >
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Guardar en
                </p>
              </div>
              <p className="mt-0.5 truncate text-[13px] font-semibold text-foreground">
                {pistoleoUbicacion || "Almacén"}
              </p>
            </motion.div>

            {/* KPI 4: Total equipos en el sistema */}
            <motion.div
              whileHover={{ scale: 1.02 }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="press-card anim-slide-up rounded-lg bg-muted/20 p-2.5 text-card-foreground"
              style={{ animationDelay: "180ms" }}
            >
              <div className="flex items-center gap-1.5">
                <Boxes className="h-3 w-3 text-muted-foreground" {...ICON_PROPS} />
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  En sistema
                </p>
              </div>
              <p className="mt-0.5 text-xl font-bold tabular tabular-nums text-foreground">
                {enSistemaCount}
              </p>
            </motion.div>
          </div>

          {/* Selector de modelo del inventario — con buscador */}
          <div className="anim-slide-up rounded-lg p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Equipo del inventario
            </p>
            <ModeloBuscador
              productosUnicos={productosUnicos}
              modeloSeleccionado={modeloSeleccionado}
              onSelect={setModeloSeleccionado}
            />
            {modeloSeleccionado && (
              <motion.button
                whileTap={{ scale: 0.97 }}
                transition={{ type: "spring", stiffness: 300, damping: 15 }}
                onClick={() => setModeloSeleccionado("")}
                className="press mt-2 inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" {...ICON_PROPS} /> Cambiar
              </motion.button>
            )}
          </div>

          {/* Config panel avanzado (colapsable) — estado de destino + ubicación de guardado */}
          {showConfig && (
            <div className="anim-slide-up rounded-lg p-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Estado y ubicación de guardado
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Estado</Label>
                  <Select
                    value={pistoleoEstado}
                    onValueChange={(v) => setPistoleoConfig({ pistoleoEstado: v as EstadoEquipo })}
                  >
                    <SelectTrigger className="h-9 rounded-lg border-border bg-background text-[13px] w-auto min-w-[140px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-lg">
                      {ESTADOS.map((est) => (
                        <SelectItem key={est} value={est}>
                          {ESTADO_META[est].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Guardar en</Label>
                  <Select
                    value={pistoleoUbicacion || "Almacén"}
                    onValueChange={(v) => setPistoleoConfig({ pistoleoUbicacion: v })}
                  >
                    <SelectTrigger className="h-9 rounded-lg border-border bg-background text-[13px] w-auto min-w-[160px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-lg">
                      <SelectItem value="Almacén">Almacén</SelectItem>
                      <SelectItem value="Taller">Taller</SelectItem>
                      <SelectItem value="Cuarto Técnico">Cuarto Técnico</SelectItem>
                      <SelectItem value="Bodega de Averías">Bodega de Averías</SelectItem>
                      <SelectItem value="Bodega de Retiro">Bodega de Retiro</SelectItem>
                      <SelectItem value="Devolver a Proveedor">Devolver a Proveedor</SelectItem>
                      <SelectItem value="Estantería">Estantería</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* Checkboxes: marcar qué campos se van a pistolear */}
          <div className="anim-slide-up">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Campos a pistolear
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {ORDEN_CAMPOS.map((campo) => {
                const marcado = pistoleoCamposMarcados.includes(campo);
                return (
                  <motion.button
                    key={campo}
                    whileTap={{ scale: 0.97 }}
                    transition={{ type: "spring", stiffness: 300, damping: 15 }}
                    onClick={() => toggleCampoMarcado(campo)}
                    className={cn(
                      "press flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      marcado
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-4 w-4 items-center justify-center rounded-full border",
                        marcado ? "border-background bg-background" : "border-muted-foreground"
                      )}
                    >
                      {marcado && <Check className="h-2.5 w-2.5 text-foreground" {...ICON_PROPS} />}
                    </span>
                    {CAMPOS_PISTOLEO_META[campo].label}
                  </motion.button>
                );
              })}
              <div className="ml-auto flex items-center gap-2 text-[11px] text-muted-foreground">
                {hayParcial && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-background px-2.5 py-1 text-[11px] text-muted-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                    {parcial.length}/{camposEsperados}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Panel: prefijo de validación (con toggle on/off) */}
          <div className="anim-slide-up rounded-lg p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Prefijo de validación
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                checked={settings.pistoleoPrefijoEnabled}
                onCheckedChange={(v) => setSetting("pistoleoPrefijoEnabled", v)}
              />
              <Input
                value={settings.pistoleoPrefijo}
                onChange={(e) => setSetting("pistoleoPrefijo", e.target.value.toUpperCase())}
                placeholder="Prefijo (ej: ZTE)"
                className="h-9 flex-1 rounded-lg border-border bg-background font-mono uppercase text-[13px]"
                disabled={!settings.pistoleoPrefijoEnabled}
              />
              {settings.pistoleoPrefijo && settings.pistoleoPrefijoEnabled && (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 300, damping: 15 }}
                  onClick={() => setSetting("pistoleoPrefijo", "")}
                  className="press inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3 w-3" {...ICON_PROPS} /> Limpiar
                </motion.button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Resumen — full width debajo de las columnas */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <ResumenCard label="Capturadas" value={String(pistoleoFilas.length)} tone="neutral" />
        <ResumenCard
          label="Última serie"
          value={pistoleoFilas[0]?.valores[0] ?? "—"}
          mono
          tone="info"
        />
        <ResumenCard label="Campos" value={camposMarcadosOrdenados.map((c) => CAMPOS_PISTOLEO_META[c].short).join(" · ")} tone="warn" />
        <ResumenCard label="Estado destino" value={ESTADO_META[pistoleoEstado].short} tone="ok" />
      </div>

      {/* Modal: Preview antes de guardar */}
      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-h-[85vh] gap-0 overflow-hidden rounded-lg p-0 sm:max-w-2xl">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="grid"
          >
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
              <Eye className="h-4 w-4 text-muted-foreground" {...ICON_PROPS} />
              {pistoleoFilas.length} serie(s)
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 px-5 py-4">
            {/* Resumen */}
            <div className="grid grid-cols-3 overflow-hidden rounded-lg bg-card">
              <div className="border-r border-border p-3 text-center">
                <p className="text-[20px] font-semibold tabular-nums text-foreground">{pistoleoFilas.length}</p>
              </div>
              <div className="border-r border-border p-3 text-center">
                <p className="text-[20px] font-semibold tabular-nums text-foreground">{pistoleoFilas.length - duplicadosSistema.length}</p>
              </div>
              <div className="p-3 text-center">
                <p className="text-[20px] font-semibold tabular-nums text-foreground">{duplicadosSistema.length}</p>
              </div>
            </div>
            {/* Lista scroll */}
            <div className="max-h-64 overflow-y-auto scroll-thin rounded-lg border border-border bg-background">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-background">
                  <tr className="border-b border-border/30 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2 font-medium">#</th>
                    {camposTabla.map((c) => (
                      <th key={c} className="px-3 py-2 font-medium">{CAMPOS_PISTOLEO_META[c].label}</th>
                    ))}
                    <th className="px-3 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {pistoleoFilas.slice(0, 200).map((f, i) => {
                    // Campos de ESTA fila
                    const camposFila = (f.camposMarcados && f.camposMarcados.length > 0)
                      ? f.camposMarcados
                      : camposMarcadosOrdenados;
                    const camposOrdenFila = ORDEN_CAMPOS.filter((c) => camposFila.includes(c as any));
                    const idxFila = (campo: string) => camposOrdenFila.indexOf(campo);
                    const valoresPorCampo: Record<string, string> = {};
                    camposTabla.forEach((c) => {
                      const idx = idxFila(c);
                      valoresPorCampo[c] = idx >= 0 ? (f.valores[idx] ?? "") : "";
                    });
                    const serie = valoresPorCampo.serie ?? "";
                    const yaEnSistema = seriesExistentesSet.has(serie.trim().toLowerCase());
                    return (
                      <tr key={f.id} className="transition-colors hover:bg-muted/40">
                        <td className="px-3 py-2 text-[11px] tabular-nums text-muted-foreground">{i + 1}</td>
                        {camposTabla.map((c) => (
                          <td key={c} className="px-3 py-2 font-mono text-[12px] text-muted-foreground">
                            {valoresPorCampo[c] || "—"}
                          </td>
                        ))}
                        <td className="px-3 py-2">
                          {yaEnSistema ? (
                            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                              <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                              <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {/* Nombre del ingreso — para acordarte después qué era */}
          <div className="border-t border-border px-5 py-3">
            <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Nombre de este ingreso <span className="font-normal normal-case text-muted-foreground/60">(para acordarte después)</span>
            </label>
            <input
              type="text"
              value={nombreIngreso}
              onChange={(e) => setNombreIngreso(e.target.value)}
              placeholder="Ej: Ingreso Infinity lote octubre · Recepción proveedor XYZ · Regularización"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-[13px] text-foreground outline-none focus:border-foreground"
              autoFocus
            />
          </div>
          <DialogFooter className="border-t border-border px-5 py-4 sm:justify-end">
            <DialogClose asChild>
              <motion.div
                whileTap={{ scale: 0.97 }}
                transition={{ type: "spring", stiffness: 300, damping: 15 }}
                className="inline-flex"
              >
                <Button variant="outline" className="h-9 rounded-lg border-border bg-background px-3.5 text-[13px] font-medium hover:bg-muted">
                  Cancelar
                </Button>
              </motion.div>
            </DialogClose>
            <motion.div
              whileTap={{ scale: 0.97 }}
              transition={{ type: "spring", stiffness: 300, damping: 15 }}
              className="inline-flex"
            >
              <Button
                onClick={handleConfirmarReal}
                className="h-9 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background hover:bg-foreground/90"
              >
                <Save className="mr-1.5 h-4 w-4" {...ICON_PROPS} />
                Guardar {pistoleoFilas.length}
              </Button>
            </motion.div>
          </DialogFooter>
          </motion.div>
        </DialogContent>
      </Dialog>

      {/* Modal: Detalle de duplicados */}
      <Dialog open={showDuplicadosModal} onOpenChange={setShowDuplicadosModal}>
        <DialogContent className="max-h-[85vh] gap-0 overflow-hidden rounded-lg p-0 sm:max-w-lg">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="grid"
          >
          <DialogHeader className="border-b border-border px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
              <AlertCircle className="h-4 w-4 text-muted-foreground" {...ICON_PROPS} />
              {lastConfirmResult?.duplicados?.length ?? duplicadosSistema.length} ya registradas
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-96 overflow-y-auto scroll-thin px-5 py-4">
            <ul className="flex flex-col gap-1.5">
              {(lastConfirmResult?.duplicados ?? duplicadosSistema).map((s, i) => {
                const eq = findEquipmentBySerie(s);
                return (
                  <li
                    key={`${s}-${i}`}
                    className="flex items-center gap-3 rounded-lg bg-muted/30 px-3 py-2.5"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-muted-foreground" {...ICON_PROPS} />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[12px] font-medium text-foreground">{s}</p>
                      {eq && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {eq.modelo} · {ESTADO_META[eq.estado].label} · {new Date(eq.createdAt).toLocaleDateString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" })}
                        </p>
                      )}
                    </div>
                    {eq && (
                      <span className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground">
                        {ESTADO_META[eq.estado].short}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <DialogFooter className="border-t border-border px-5 py-4 sm:justify-end">
            <DialogClose asChild>
              <motion.div
                whileTap={{ scale: 0.97 }}
                transition={{ type: "spring", stiffness: 300, damping: 15 }}
                className="inline-flex"
              >
                <Button variant="outline" className="h-9 rounded-lg border-border bg-background px-3.5 text-[13px] font-medium hover:bg-muted">
                  Entendido
                </Button>
              </motion.div>
            </DialogClose>
          </DialogFooter>
          </motion.div>
        </DialogContent>
      </Dialog>
      {ConfirmDialog}
    </div>
  );
}

/** Selector de equipo empresarial — panel profesional con búsqueda y tarjetas */
function ModeloBuscador({
  productosUnicos,
  modeloSeleccionado,
  onSelect,
}: {
  productosUnicos: { id: string; name: string; sku?: string; categoria?: string; quantity?: number }[];
  modeloSeleccionado: string;
  onSelect: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return productosUnicos.slice(0, 30);
    return productosUnicos
      .filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? "").toLowerCase().includes(q))
      .slice(0, 30);
  }, [productosUnicos, search]);

  const seleccionado = productosUnicos.find((p) => p.name === modeloSeleccionado);

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setSearch(""); }}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            "flex h-11 w-full items-center justify-between rounded border bg-background px-4 text-left transition-all",
            open
              ? "border-foreground ring-1 ring-foreground/20"
              : modeloSeleccionado
                ? "border-foreground/30 hover:border-foreground/50"
                : "border-foreground/15 hover:border-foreground/40"
          )}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <Boxes className="h-4 w-4 shrink-0 text-muted-foreground" {...ICON_PROPS} />
            {seleccionado ? (
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-[13px] font-semibold text-foreground">{seleccionado.name}</span>
                {seleccionado.sku && (
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{seleccionado.sku}</span>
                )}
              </span>
            ) : (
              <span className="text-[13px] text-muted-foreground">Seleccionar equipo del catálogo</span>
            )}
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} {...ICON_PROPS} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] min-w-[300px] rounded border border-foreground/15 bg-background p-0 shadow-xl"
        align="start"
        sideOffset={6}
      >
        {/* Barra de búsqueda */}
        <div className="border-b border-foreground/10 p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" {...ICON_PROPS} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o SKU…"
              className="h-9 w-full rounded border border-foreground/15 bg-background pl-8 pr-3 text-[13px] text-foreground outline-none focus:border-foreground"
              autoFocus
            />
          </div>
        </div>
        {/* Lista de resultados */}
        <div className="max-h-[240px] overflow-y-auto scroll-thin">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[13px] text-muted-foreground">No se encontraron equipos</p>
              <p className="mt-1 text-[11px] text-muted-foreground/60">Añádelos en Catálogo → /catalogo</p>
            </div>
          ) : (
            filtered.map((p) => {
              const isSelected = p.name === modeloSeleccionado;
              return (
                <button
                  key={p.id}
                  onClick={() => { onSelect(p.name); setOpen(false); setSearch(""); }}
                  className={cn(
                    "flex w-full items-center gap-3 border-b border-foreground/8 px-4 py-2.5 text-left transition-colors last:border-b-0",
                    isSelected ? "bg-foreground/5" : "hover:bg-muted/40"
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("truncate text-[13px]", isSelected ? "font-semibold text-foreground" : "font-medium text-foreground")}>
                      {p.name}
                    </span>
                    <span className="flex items-center gap-2">
                      {p.sku && <span className="font-mono text-[10px] text-muted-foreground">{p.sku}</span>}
                      {p.categoria && (
                        <span className="rounded-sm border border-foreground/15 px-1 py-px text-[9px] font-medium uppercase tracking-wide text-muted-foreground">{p.categoria}</span>
                      )}
                      {p.quantity !== undefined && p.quantity > 0 && (
                        <span className="text-[10px] tabular-nums text-muted-foreground">{p.quantity} und</span>
                      )}
                    </span>
                  </span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-foreground" {...ICON_PROPS} />}
                </button>
              );
            })
          )}
        </div>
        {/* Footer */}
        {productosUnicos.length > 30 && (
          <div className="border-t border-foreground/10 bg-muted/20 px-4 py-1.5 text-[10px] text-muted-foreground">
            {search ? `${filtered.length} resultado(s)` : `Mostrando 30 de ${productosUnicos.length} — escribe para filtrar`}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ResumenCard({
  label,
  value,
  tone,
  mono,
}: {
  label: string;
  value: string;
  tone: "neutral" | "info" | "warn" | "ok";
  mono?: boolean;
}) {
  // tone is intentionally accepted but visual styling is intentionally neutral
  // per minimalist design (all cards use the same border + background).
  void tone;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("mt-1 truncate text-[14px] font-medium text-foreground", mono && "font-mono")}>
        {value}
      </p>
    </div>
  );
}
