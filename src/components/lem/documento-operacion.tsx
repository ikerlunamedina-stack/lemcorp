"use client";
// Documento de operaciones (Recepción, Transferencia, Salida o Ajuste):
// cabecera según la clase + panel "Añadir productos" + tabla "Productos a mover" con ubicación por línea.
// Flujo: elegir proyecto → almacenes de ese proyecto → Guardar (borrador) → añadir materiales del almacén de origen
//        → Enviar a revisión (solo lectura) → Aprobar → Validar (mueve el stock) · Cancelado.
import { EsqueletoPagina } from "@/components/lem/esqueleto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Ban, Check, CheckCheck, Loader2, Printer, RotateCcw, Save, ScanLine, Search, Send, Trash2, Truck, Undo2,
} from "lucide-react";
import { useAuth } from "@/components/lem/auth-provider";
import { Combo, type OpcionCombo } from "@/components/lem/combo";
import { Field, PageBody, StatusPill, selectCorp } from "@/components/lem/corp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  CLASES, ESTADO_DOC, MOTIVO_AJUSTE, TIPO_OPERACION, fechaDoc,
  type ClaseDoc, type EstadoDoc, type MotivoAjusteDoc, type TipoOperacionDoc,
} from "@/lib/documentos-meta";
import { normalizarNombre } from "@/lib/normalizar";
import { esPedidoTecnico } from "@/lib/reabastecimiento-meta";
import { extraerSeries } from "@/lib/series-excel";
import { agregarMacsPendientes, borrarPaquete, leerPaquete, tomarMacsDe, type PaquetePistoleo } from "@/lib/pistoleo-recepcion";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

// ─────────── Tipos ───────────
interface UbicacionOpt { id: string; ruta: string; principal: boolean; activo: boolean }
interface AlmacenOpt {
  id: string; nombre: string; codigo: string | null; tipo: string; activo: boolean; obraId: string; obraNombre: string; ubicaciones: UbicacionOpt[];
  padreId: string | null; persona: { nombre: string } | null;
}
/** Almacén de un técnico / cuadrilla / contrata (frente a los almacenes de zona: Norte, Sur…). */
const esContrata = (a: AlmacenOpt) => a.tipo === "CONTRATISTA" || !!a.padreId || !!a.persona;
/** En transferencias, qué clase de almacén va en cada lado según la operación. */
const LADOS_OPERACION: Partial<Record<TipoOperacionDoc, { origen: "almacen" | "contrata"; destino: "almacen" | "contrata" }>> = {
  CONSIGNACION_ENTREGADA: { origen: "almacen", destino: "contrata" },
  DEVOLUCION_CONTRATA: { origen: "contrata", destino: "almacen" },
  ENTRE_ALMACENES: { origen: "almacen", destino: "almacen" },
  ENTRE_CONTRATAS: { origen: "contrata", destino: "contrata" },
};
interface ProyectoOpt { id: string; nombre: string; activo: boolean }
export interface Producto { id: string; sku: string; nombre: string; udm: string | null; requiereSerie: boolean; activo: boolean; precio: number | null }
interface Socio { id: string; nombre: string; ruc: string | null; categoria: "CLIENTE" | "PROVEEDOR" | "TRANSPORTISTA"; activo: boolean }
interface Linea { key: string; productoId: string; cantidad: number; series: string[]; ubicOrigenId: string; ubicDestinoId: string; precio: string }
interface DocServidor {
  id: string; referencia: string | null; estado: EstadoDoc; tipoOperacion: TipoOperacionDoc | null; motivoAjuste: MotivoAjusteDoc | null;
  almacenOrigenId: string | null; almacenDestinoId: string | null; ubicacionOrigenId: string | null; ubicacionDestinoId: string | null;
  socioId: string | null; numeroPedido: string | null; transportistaId: string | null; placa: string | null; conductor: string | null;
  fechaTraslado: string | null; documento: string | null; instrucciones: string | null; observacion: string | null; usuario: string | null;
  createdAt: string; validadoEn: string | null;
  /** Técnico que confirma la recepción desde su celular (consignación a un técnico con usuario): solo él valida */
  confirmaTecnico?: string | null;
  obra: { id: string; nombre: string };
  ordenTrabajo?: { id: string; numero: string } | null;
  ordenTrabajoRetiro?: { id: string; numero: string } | null;
  items: { productoId: string; cantidad: number; series: string[]; ubicacionOrigenId: string | null; ubicacionDestinoId: string | null; precioUnitario: number | null }[];
}
type Accion = "revision" | "aprobar" | "borrador" | "validar" | "cancelar";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const avisar = (e: unknown, titulo = "No se pudo completar") =>
  toast({ title: titulo, description: e instanceof Error ? e.message : String(e), variant: "destructive" });
const hoyISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
let contador = 0;
const nuevaClave = () => `l${Date.now().toString(36)}${(contador++).toString(36)}`;

const MENSAJE_ACCION: Record<Accion, string> = {
  revision: "Enviado a revisión", aprobar: "Documento aprobado", borrador: "Regresado a borrador",
  validar: "Validado: stock actualizado", cancelar: "Documento cancelado",
};

// ═══════════════════════════════════════════════════════════════════════
type ListasDoc = {
  estructura: { empresas: { obras: { id: string; nombre: string; activo: boolean; almacenes: Omit<AlmacenOpt, "obraId" | "obraNombre">[] }[] }[] };
  productos: Producto[];
  socios: Socio[];
};
/** Memoria de la pestaña: listas de la última carga y documentos recién guardados (se usan una vez). */
const MEMORIA: { listas?: ListasDoc; docs: Map<string, DocServidor> } = { docs: new Map() };

export function DocumentoOperacion({ clase, id, inicial }: {
  clase: ClaseDoc;
  id?: string;
  /** Valores iniciales de un documento nuevo (p. ej. "Pedir reabastecimiento" desde el stock de una cuadrilla) */
  inicial?: { tipoOperacion?: string; origenId?: string; destinoId?: string; pistoleo?: boolean };
}) {
  const cfg = CLASES[clase];
  const router = useRouter();
  const { usuario } = useAuth();
  const esAjuste = clase === "ajustes";

  const [doc, setDoc] = useState<DocServidor | null>(null);
  const [cargando, setCargando] = useState(true);
  const [almacenes, setAlmacenes] = useState<AlmacenOpt[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoOpt[]>([]);
  const [proyectoId, setProyectoId] = useState("");
  const [productos, setProductos] = useState<Producto[]>([]);
  const [socios, setSocios] = useState<Socio[]>([]);
  const [stock, setStock] = useState<Map<string, number>>(new Map()); // "ubicId|prodId" → cantidad

  // Cabecera
  const [tipoOperacion, setTipoOperacion] = useState<TipoOperacionDoc | "">(
    cfg.operaciones.length === 1 ? cfg.operaciones[0]
      : inicial?.tipoOperacion && (cfg.operaciones as string[]).includes(inicial.tipoOperacion) ? inicial.tipoOperacion as TipoOperacionDoc : "",
  );
  const [sentido, setSentido] = useState<"INGRESO" | "SALIDA">("SALIDA"); // solo ajustes
  const [origenId, setOrigenId] = useState(inicial?.origenId ?? "");
  const [destinoId, setDestinoId] = useState(inicial?.destinoId ?? "");
  const [ubicOrigenId, setUbicOrigenId] = useState("");
  const [ubicDestinoId, setUbicDestinoId] = useState("");
  const [socioId, setSocioId] = useState("");
  const [numeroPedido, setNumeroPedido] = useState("");
  const [motivo, setMotivo] = useState<MotivoAjusteDoc | "">("");
  const [transportistaId, setTransportistaId] = useState("");
  const [placa, setPlaca] = useState("");
  const [conductor, setConductor] = useState("");
  const [fechaTraslado, setFechaTraslado] = useState(hoyISO());
  const [guia, setGuia] = useState("");
  const [instrucciones, setInstrucciones] = useState("");
  const [observacion, setObservacion] = useState("");
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [seriesDe, setSeriesDe] = useState<string | null>(null);
  const [verTransporte, setVerTransporte] = useState(false);
  const [confirmarValidar, setConfirmarValidar] = useState(false);
  // Recepción armada desde "Pistolear series" → "Subir al sistema"
  const [pistoleo, setPistoleo] = useState<PaquetePistoleo | null>(null);
  const pistoleoLeido = useRef(false);

  const tieneOrigen = cfg.origen || (esAjuste && sentido === "SALIDA");
  const tieneDestino = cfg.destino || (esAjuste && sentido === "INGRESO");
  const estado: EstadoDoc = doc?.estado ?? "BORRADOR";
  const esNuevo = !id;
  const almacenPropio = tieneOrigen ? origenId : destinoId;
  const puedeOperar = !!usuario && usuario.rol !== "CONSULTA" && !(esAjuste && usuario.rol === "ALMACENERO")
    && (usuario.rol !== "ALMACENERO" || !almacenPropio || almacenPropio === usuario.almacenId);
  const editable = puedeOperar && estado === "BORRADOR";

  // ── Carga inicial ──
  // Con listas ya recordadas en esta pestaña (y, si es un documento, recién guardado aquí mismo)
  // la pantalla se pinta al instante; las listas frescas llegan por detrás y la reemplazan.
  useEffect(() => {
    let vivo = true;
    const docMemo = id ? MEMORIA.docs.get(id) : undefined;
    if (id) MEMORIA.docs.delete(id);
    let iniciado = false;
    const aplicarListas = (l: ListasDoc) => {
      const obras = l.estructura.empresas[0]?.obras ?? [];
      setProyectos(obras.map((o) => ({ id: o.id, nombre: o.nombre, activo: o.activo })));
      setAlmacenes(obras.flatMap((o) => o.almacenes.map((a) => ({ ...a, activo: a.activo && o.activo, obraId: o.id, obraNombre: o.nombre }))));
      setProductos(l.productos);
      setSocios(l.socios);
      return obras;
    };
    const iniciar = (obras: ListasDoc["estructura"]["empresas"][number]["obras"], d: DocServidor | null) => {
      iniciado = true;
      // Un solo proyecto activo: queda elegido
      const activos = obras.filter((o) => o.activo);
      if (!d && activos.length === 1) setProyectoId(activos[0].id);
      const pre = obras.find((o) => o.almacenes.some((a) => a.id === (inicial?.destinoId || inicial?.origenId)));
      if (!d && pre) setProyectoId(pre.id);
      if (d) cargarDoc(d);
    };
    if (MEMORIA.listas && (!id || docMemo)) {
      iniciar(aplicarListas(MEMORIA.listas), docMemo ?? null);
      setCargando(false);
    }
    (async () => {
      try {
        const [e, p, s, d] = await Promise.all([
          api<ListasDoc["estructura"]>("/api/v1/estructura"),
          api<{ productos: Producto[] }>("/api/v1/productos"),
          api<{ socios: Socio[] }>("/api/v1/socios"),
          id && !docMemo ? api<{ documento: DocServidor }>(`/api/v1/documentos/${id}`) : Promise.resolve(null),
        ]);
        const listas: ListasDoc = { estructura: e, productos: p.productos, socios: s.socios };
        MEMORIA.listas = listas;
        if (!vivo) return;
        const obras = aplicarListas(listas);
        if (!iniciado) iniciar(obras, d?.documento ?? null);
      } catch (err) {
        avisar(err, "No se pudo cargar");
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
     
  }, [id]);

  function cargarDoc(d: DocServidor) {
    setDoc(d);
    setProyectoId(d.obra.id);
    setTipoOperacion(d.tipoOperacion ?? "");
    setOrigenId(d.almacenOrigenId ?? "");
    setDestinoId(d.almacenDestinoId ?? "");
    setUbicOrigenId(d.ubicacionOrigenId ?? "");
    setUbicDestinoId(d.ubicacionDestinoId ?? "");
    if (esAjuste) setSentido(d.almacenDestinoId ? "INGRESO" : "SALIDA");
    setSocioId(d.socioId ?? "");
    setNumeroPedido(d.numeroPedido ?? "");
    setMotivo(d.motivoAjuste ?? "");
    setTransportistaId(d.transportistaId ?? "");
    setPlaca(d.placa ?? "");
    setConductor(d.conductor ?? "");
    setFechaTraslado(d.fechaTraslado ? d.fechaTraslado.slice(0, 10) : "");
    setGuia(d.documento ?? "");
    setInstrucciones(d.instrucciones ?? "");
    setObservacion(d.observacion ?? "");
    setLineas(d.items.map((i) => ({
      key: nuevaClave(), productoId: i.productoId, cantidad: i.cantidad, series: i.series,
      ubicOrigenId: i.ubicacionOrigenId ?? "", ubicDestinoId: i.ubicacionDestinoId ?? "",
      precio: i.precioUnitario != null ? String(i.precioUnitario) : "",
    })));
  }

  // Viene de Pistolear: productos y series ya puestos (una sola vez, cuando ya está el catálogo)
  useEffect(() => {
    if (!esNuevo || !inicial?.pistoleo || pistoleoLeido.current || !productos.length) return;
    pistoleoLeido.current = true;
    const p = leerPaquete();
    if (!p) { toast({ title: "No hay series pistoleadas por subir", description: "Vuelve a Pistolear series y pulsa Subir al sistema." }); return; }
    const existentes = new Set(productos.map((x) => x.id));
    const grupos = p.grupos.filter((g) => existentes.has(g.productoId));
    setPistoleo({ ...p, grupos });
    setLineas(grupos.map((g) => ({ key: nuevaClave(), productoId: g.productoId, cantidad: g.series.length, series: g.series, ubicOrigenId: "", ubicDestinoId: "", precio: "" })));
    setTipoOperacion((t) => t || "CONSIGNACION_RECIBIDA");
    setObservacion((o) => o || `Series pistoleadas (${grupos.reduce((n, g) => n + g.series.length, 0)})`);
  }, [esNuevo, inicial?.pistoleo, productos]);

  // Almacenero: su almacén por defecto
  useEffect(() => {
    if (!esNuevo || !usuario?.almacenId) return;
     
    const propio = almacenes.find((a) => a.id === usuario.almacenId);
    if (propio && !proyectoId) setProyectoId(propio.obraId);
    if (tieneOrigen && !origenId) setOrigenId(usuario.almacenId);
    else if (!tieneOrigen && tieneDestino && !destinoId) setDestinoId(usuario.almacenId);
  }, [esNuevo, usuario?.almacenId, tieneOrigen, tieneDestino, origenId, destinoId, almacenes, proyectoId]);

  // Stock de todo el almacén de origen, por ubicación
  useEffect(() => {
    if (!tieneOrigen || !origenId) { setStock(new Map()); return; }
    // Disponible = físico − reservado por OTROS documentos (lo de este documento no se descuenta)
    api<{ stock: { productoId: string; ubicacionId: string; disponible: number }[] }>(`/api/v1/stock?almacenId=${origenId}${id ? `&excluir=${id}` : ""}`)
      .then((r) => setStock(new Map(r.stock.map((s) => [`${s.ubicacionId}|${s.productoId}`, s.disponible]))))
      .catch((e) => avisar(e, "No se pudo leer el stock"));
  }, [tieneOrigen, origenId, id, doc?.estado]);

  const prodPorId = useMemo(() => new Map(productos.map((p) => [p.id, p])), [productos]);
  const almPorId = useMemo(() => new Map(almacenes.map((a) => [a.id, a])), [almacenes]);
  const origen = tieneOrigen ? almPorId.get(origenId) : undefined;
  const destino = tieneDestino ? almPorId.get(destinoId) : undefined;
  // Solo los almacenes del proyecto elegido
  const lados = clase === "transferencias" && tipoOperacion ? LADOS_OPERACION[tipoOperacion] : undefined;
  const nombreDe = (a: AlmacenOpt) => a.persona?.nombre ?? a.nombre;
  const opcionesAlmacen = (lado: "origen" | "destino"): OpcionCombo[] => {
    const clasePedida = lados?.[lado];
    const zonaPorId = new Map(almacenes.map((a) => [a.id, a]));
    // Destino dentro de la zona del origen: desde Almacén Norte solo las cuadrillas del Norte,
    // y un técnico del Norte solo devuelve a Almacén Norte
    const orig = lado === "destino" && lados ? almacenes.find((a) => a.id === origenId) : undefined;
    const zonaOrigen = orig ? (esContrata(orig) ? orig.padreId : orig.id) : null;
    const enZona = (a: AlmacenOpt) => !zonaOrigen || (esContrata(a) ? a.padreId === zonaOrigen : a.id === zonaOrigen);
    // Recepciones entran a un almacén y las salidas salen de un almacén: nunca el stock de un técnico
    const deTecnico = (a: AlmacenOpt) => !!a.padreId || !!a.persona;
    const soloAlmacenes = (clase === "recepciones" && lado === "destino") || (clase === "salidas" && lado === "origen");
    return almacenes
      .filter((a) => a.obraId === proyectoId && (a.activo || a.id === origenId || a.id === destinoId))
      .filter((a) => !soloAlmacenes || !deTecnico(a) || a.id === (lado === "origen" ? origenId : destinoId))
      .filter((a) => !clasePedida || (clasePedida === "contrata") === esContrata(a) || a.id === (lado === "origen" ? origenId : destinoId))
      .filter((a) => lado !== "destino" || !lados || lados.origen === lados.destino && lados.origen === "almacen" || enZona(a) || a.id === destinoId)
      .map((a) => ({ value: a.id, label: nombreDe(a), sub: [a.codigo, a.padreId ? zonaPorId.get(a.padreId)?.nombre : null].filter(Boolean).join(" · ") || undefined }));
  };
  const ubicsDe = (a?: AlmacenOpt) => (a?.ubicaciones ?? []).filter((u) => u.activo);
  const principalDe = (a?: AlmacenOpt) => a?.ubicaciones.find((u) => u.principal && u.activo)?.id ?? "";
  const rutaDe = (a: AlmacenOpt | undefined, uid: string) => a?.ubicaciones.find((u) => u.id === uid)?.ruta ?? "";

  // Desde Pistolear: si solo hay un almacén posible o un solo operador, quedan elegidos (para solo confirmar)
  useEffect(() => {
    if (!pistoleo || !esNuevo) return;
    if (!destinoId && proyectoId) {
      const opciones = opcionesAlmacen("destino");
      if (opciones.length === 1) setDestinoId(opciones[0].value);
    }
    if (!socioId) {
      const clientes = socios.filter((x) => x.activo && x.categoria === "CLIENTE");
      if (clientes.length === 1) setSocioId(clientes[0].id);
    }
     
  }, [pistoleo, esNuevo, proyectoId, destinoId, socioId, socios, almacenes]);

  /** Las MAC/UA pistoleadas se guardan en los equipos cuando la recepción se valida (antes los equipos no existen). */
  const guardarMacsPistoleo = async (series: string[]) => {
    const filas = tomarMacsDe(series);
    if (!filas.length) return;
    try {
      await api("/api/v1/equipos/macs", { method: "POST", body: JSON.stringify({ filas, guardar: true }) });
    } catch (e) {
      agregarMacsPendientes(filas);
      avisar(e, "Las MAC no se guardaron");
    }
  };
  /** Ya existe la recepción: lo pistoleado deja de estar pendiente en Pistolear. */
  const soltarPistoleo = () => {
    if (!pistoleo) return;
    agregarMacsPendientes(pistoleo.macs);
    borrarPaquete();
    const subidas = new Set(pistoleo.filaIds);
    useStore.setState((st) => ({ pistoleoFilas: st.pistoleoFilas.filter((f) => !subidas.has(f.id)) }));
    setPistoleo(null);
  };

  // Ubicación de cabecera por defecto: la principal del almacén (o otra si es el mismo almacén)
  useEffect(() => {
    if (origen && !origen.ubicaciones.some((u) => u.id === ubicOrigenId)) {
       
      setUbicOrigenId(principalDe(origen));
    }
  }, [origen, ubicOrigenId]);
  useEffect(() => {
    if (!destino) return;
    if (destino.id === origen?.id && ubicDestinoId && ubicDestinoId === ubicOrigenId) {
      const otra = destino.ubicaciones.find((u) => u.activo && u.id !== ubicOrigenId);
      if (otra) setUbicDestinoId(otra.id);
      return;
    }
    if (!destino.ubicaciones.some((u) => u.id === ubicDestinoId)) setUbicDestinoId(principalDe(destino));
  }, [destino, origen, ubicDestinoId, ubicOrigenId]);

  const ubicLineaO = (l: Linea) => l.ubicOrigenId || ubicOrigenId;
  const ubicLineaD = (l: Linea) => l.ubicDestinoId || ubicDestinoId;
  const disponible = (l: Linea) => stock.get(`${ubicLineaO(l)}|${l.productoId}`) ?? 0;

  // Panel izquierdo
  const candidatos = useMemo(() => {
    const q = normalizarNombre(busqueda);
    return productos
      .filter((p) => p.activo && (!tieneOrigen || (stock.get(`${ubicOrigenId}|${p.id}`) ?? 0) > 0))
      .filter((p) => !q || normalizarNombre(`${p.sku} ${p.nombre}`).includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
      .slice(0, 400);
  }, [productos, stock, tieneOrigen, ubicOrigenId, busqueda]);

  const agregar = (p: Producto) => {
    if (!editable) return;
    const key = nuevaClave();
    setLineas((ls) => [...ls, { key, productoId: p.id, cantidad: p.requiereSerie ? 0 : 1, series: [], ubicOrigenId: "", ubicDestinoId: "", precio: "" }]);
    if (p.requiereSerie) setSeriesDe(key);
  };
  const actualizarLinea = (key: string, cambios: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.key === key ? { ...l, ...cambios } : l)));
  const quitar = (key: string) => setLineas((ls) => ls.filter((l) => l.key !== key));

  // ── Problemas ──
  const problemas = useMemo(() => {
    const p: string[] = [];
    if (!tipoOperacion) p.push("Elige el tipo de operación");
    if (!proyectoId) p.push("Elige el proyecto");
    if (tieneOrigen && !origenId) p.push(esAjuste ? "Elige el almacén afectado" : "Elige el almacén de origen");
    if (tieneDestino && !destinoId) p.push(esAjuste ? "Elige el almacén afectado" : "Elige el almacén de destino");
    if (ubicOrigenId && ubicOrigenId === ubicDestinoId) p.push("Origen y destino no pueden ser la misma ubicación");
    if (tipoOperacion === "DEVOLUCION_CLIENTE" && !socioId) p.push("Elige el cliente al que se devuelve");
    // Cantidad pedida por ubicación+producto (varias líneas pueden salir de la misma ubicación)
    const pedido = new Map<string, number>();
    for (const l of lineas) {
      const prod = prodPorId.get(l.productoId);
      if (!prod) continue;
      if (l.cantidad <= 0) p.push(`${prod.nombre}: cantidad 0`);
      else if (prod.requiereSerie && l.series.length !== l.cantidad) p.push(`${prod.nombre}: faltan series (${l.series.length}/${l.cantidad})`);
      if (tieneOrigen) { const k = `${ubicLineaO(l)}|${l.productoId}`; pedido.set(k, (pedido.get(k) ?? 0) + l.cantidad); }
      if (tieneOrigen && tieneDestino && ubicLineaO(l) && ubicLineaO(l) === ubicLineaD(l)) p.push(`${prod.nombre}: misma ubicación de origen y destino`);
    }
    for (const [k, n] of pedido) {
      const disp = stock.get(k) ?? 0;
      if (n > disp) p.push(`${prodPorId.get(k.split("|")[1])?.nombre}: solo hay ${disp} disponibles en ${rutaDe(origen, k.split("|")[0])}`);
    }
    return p;
     
  }, [tipoOperacion, proyectoId, tieneOrigen, tieneDestino, origenId, destinoId, ubicOrigenId, ubicDestinoId, socioId, lineas, prodPorId, stock, origen]);
  const erroresCabecera = problemas.filter((x) => x.startsWith("Elige") || x.startsWith("Origen y destino"));
  const faltaParaRevision = [...problemas, ...(lineas.length === 0 ? ["Añade al menos un producto"] : [])];
  const faltaParaValidar = [
    ...faltaParaRevision,
    ...((clase === "recepciones" || clase === "transferencias") && !guia.trim() ? ["Falta la guía de remisión. Complétala antes de validar."] : []),
    ...(esAjuste && !motivo ? ["Indica el motivo del ajuste"] : []),
  ];

  const cuerpo = () => JSON.stringify({
    tipoOperacion,
    almacenOrigenId: tieneOrigen ? origenId : null,
    almacenDestinoId: tieneDestino ? destinoId : null,
    ubicacionOrigenId: tieneOrigen ? ubicOrigenId || null : null,
    ubicacionDestinoId: tieneDestino ? ubicDestinoId || null : null,
    socioId: socioId || null,
    numeroPedido,
    motivoAjuste: esAjuste ? motivo || null : null,
    transportistaId: transportistaId || null,
    placa, conductor,
    fechaTraslado: fechaTraslado || null,
    documento: guia, instrucciones, observacion,
    items: lineas.filter((l) => l.cantidad > 0).map((l) => ({
      productoId: l.productoId,
      cantidad: l.cantidad,
      series: l.series.length ? l.series : undefined,
      ubicacionOrigenId: tieneOrigen && l.ubicOrigenId && l.ubicOrigenId !== ubicOrigenId ? l.ubicOrigenId : undefined,
      ubicacionDestinoId: tieneDestino && l.ubicDestinoId && l.ubicDestinoId !== ubicDestinoId ? l.ubicDestinoId : undefined,
    })),
  });

  const guardar = useCallback(async (silencioso = false): Promise<string> => {
    if (id) {
      const r = await api<{ documento: DocServidor }>(`/api/v1/documentos/${id}`, { method: "PUT", body: cuerpo() });
      cargarDoc(r.documento);
      if (!silencioso) toast({ title: "Borrador guardado", description: r.documento.referencia ?? undefined });
      return id;
    }
    const r = await api<{ documento: DocServidor }>(`/api/v1/documentos?clase=${clase}`, { method: "POST", body: cuerpo() });
    MEMORIA.docs.set(r.documento.id, r.documento); // la pantalla del documento se abre al instante
    soltarPistoleo();
    if (!silencioso) toast({ title: "Operación creada", description: `${r.documento.referencia} · Borrador` });
    return r.documento.id;
     
  }, [id, clase, tipoOperacion, sentido, origenId, destinoId, ubicOrigenId, ubicDestinoId, socioId, numeroPedido, motivo, transportistaId, placa, conductor, fechaTraslado, guia, instrucciones, observacion, lineas, pistoleo]);

  const ejecutar = async (nombre: string, fn: () => Promise<void>) => {
    setTrabajando(nombre);
    try { await fn(); } catch (e) { avisar(e); } finally { setTrabajando(null); }
  };

  const onGuardar = () => ejecutar("guardar", async () => {
    const nuevoId = await guardar();
    if (!id) router.replace(`/${clase}/${nuevoId}`);
  });

  const onAccion = (accion: Accion) => ejecutar(accion, async () => {
    let docId = id;
    if (estado === "BORRADOR" && accion === "revision") docId = await guardar(true);
    // En revisión/aprobado solo la guía es editable: se guarda antes de validar
    if (estado !== "BORRADOR" && docId && guia.trim() !== (doc?.documento ?? "")) {
      await api(`/api/v1/documentos/${docId}`, { method: "PATCH", body: JSON.stringify({ documento: guia }) });
    }
    const r = await api<{ documento: DocServidor; aviso?: string }>(`/api/v1/documentos/${docId}`, { method: "POST", body: JSON.stringify({ accion }) });
    toast({ title: MENSAJE_ACCION[accion], description: r.documento.referencia ?? undefined });
    // Despacho fuera del horario de despacho: se hizo igual, pero se avisa (queda en el historial)
    if (r.aviso) toast({ title: "Fuera de horario", description: r.aviso, variant: "destructive" });
    if (accion === "validar" && clase === "recepciones") await guardarMacsPistoleo(r.documento.items.flatMap((i) => i.series));
    if (!id) { MEMORIA.docs.set(r.documento.id, r.documento); router.replace(`/${clase}/${docId}`); }
    else cargarDoc(r.documento);
  });

  // Desde Pistolear: "Confirmar" guarda y envía a revisión; un administrador o supervisor con la guía puesta lo deja en Hecho.
  const ingresaDirecto = (usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR") && !!guia.trim();
  const onConfirmarPistoleo = () => ejecutar("confirmar", async () => {
    const docId = await guardar(true);
    const pasos: Accion[] = ingresaDirecto ? ["revision", "aprobar", "validar"] : ["revision"];
    let ultimo: DocServidor | null = null;
    try {
      for (const accion of pasos) {
        const r = await api<{ documento: DocServidor }>(`/api/v1/documentos/${docId}`, { method: "POST", body: JSON.stringify({ accion }) });
        ultimo = r.documento;
      }
      if (ultimo?.estado === "HECHO") await guardarMacsPistoleo(ultimo.items.flatMap((i) => i.series));
      toast({
        title: ultimo?.estado === "HECHO" ? "Recepción validada: las series ya están en el stock" : "Recepción enviada a revisión",
        description: ultimo?.referencia ?? undefined,
      });
    } finally {
      // Aunque un paso falle, la recepción ya existe: se abre para ver en qué quedó
      if (ultimo) MEMORIA.docs.set(docId, ultimo); else MEMORIA.docs.delete(docId);
      router.replace(`/${clase}/${docId}`);
    }
  });

  if (cargando) {
    return <EsqueletoPagina />;
  }
  if (id && !doc) {
    return <PageBody><p className="text-muted-foreground">No se encontró el documento. <Link href={`/${clase}`} className="text-primary hover:underline">Volver a la lista</Link></p></PageBody>;
  }

  const lineaSeries = seriesDe ? lineas.find((l) => l.key === seriesDe) : undefined;
  const totalUnidades = lineas.reduce((s, l) => s + l.cantidad, 0);
  // Precio unitario: el del catálogo de productos (solo se cambia en Productos → Editar).
  // Los documentos antiguos que guardaron su propio precio lo siguen mostrando.
  const precioDe = (l: Linea) => (l.precio !== "" ? Number(l.precio) : prodPorId.get(l.productoId)?.precio ?? null);
  const totalValor = clase === "recepciones" ? lineas.reduce((s, l) => s + l.cantidad * (precioDe(l) || 0), 0) : 0;
  const sociosDocumento = socios.filter((s) => (s.activo || s.id === socioId) && (clase === "recepciones" ? s.categoria !== "TRANSPORTISTA" : s.categoria === "CLIENTE"));
  const transportistas = socios.filter((s) => s.categoria === "TRANSPORTISTA" && (s.activo || s.id === transportistaId));
  const transportista = socios.find((s) => s.id === transportistaId);
  const conTransporte = clase !== "ajustes";
  // Pedido hecho por el técnico desde su celular: el almacenero de origen lo despacha (aprueba) y el técnico confirma al recibir
  const pedidoTecnico = esPedidoTecnico(doc);
  const confirmaTecnico = doc?.confirmaTecnico ?? null;
  const puedeAprobar = usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR" || (pedidoTecnico && usuario?.rol === "ALMACENERO");

  // Campos de almacén/ubicación reutilizables
  const campoAlmacen = (lado: "origen" | "destino", etiqueta: string) => {
    const valor = lado === "origen" ? origenId : destinoId;
    return (
      <Field label={<>{etiqueta} <span className="text-danger">*</span></>}>
        <Combo
          value={valor}
          onChange={(v) => {
            if (lado === "origen") {
              setOrigenId(v);
              setLineas((ls) => ls.map((l) => ({ ...l, ubicOrigenId: "", series: [] })));
              if (lados) { setDestinoId(""); setUbicDestinoId(""); } // el destino depende de la zona del origen
            }
            else { setDestinoId(v); setLineas((ls) => ls.map((l) => ({ ...l, ubicDestinoId: "" }))); }
          }}
          opciones={opcionesAlmacen(lado)}
          disabled={!editable || !proyectoId || (usuario?.rol === "ALMACENERO" && (lado === "origen" ? tieneOrigen : !tieneOrigen))}
          placeholder={proyectoId ? "Seleccionar almacén…" : "Elige primero el proyecto"}
          ariaLabel={etiqueta}
        />
      </Field>
    );
  };
  const campoUbicacion = (lado: "origen" | "destino", etiqueta: string) => {
    const alm = lado === "origen" ? origen : destino;
    const valor = lado === "origen" ? ubicOrigenId : ubicDestinoId;
    return (
      <Field label={etiqueta}>
        <select
          className={cn(selectCorp, "font-mono")}
          value={valor}
          disabled={!editable || !alm}
          onChange={(e) => (lado === "origen" ? setUbicOrigenId(e.target.value) : setUbicDestinoId(e.target.value))}
          aria-label={etiqueta}
        >
          {!alm && <option value="">Seleccionar…</option>}
          {ubicsDe(alm).map((u) => <option key={u.id} value={u.id} disabled={lado === "destino" && u.id === ubicOrigenId}>{u.ruta}</option>)}
        </select>
      </Field>
    );
  };
  const campoNA = (etiqueta: string) => (
    <Field label={etiqueta}><Input value="N/A" disabled className="h-9" /></Field>
  );
  const campoTipo = (
    <Field label={<>Tipo de operación <span className="text-danger">*</span></>}>
      <select className={selectCorp} value={tipoOperacion} disabled={!editable} onChange={(e) => setTipoOperacion(e.target.value as TipoOperacionDoc)}>
        {cfg.operaciones.length > 1 && <option value="">Seleccionar tipo</option>}
        {cfg.operaciones.map((t) => <option key={t} value={t}>{TIPO_OPERACION[t]}</option>)}
        {tipoOperacion && !cfg.operaciones.includes(tipoOperacion) && <option value={tipoOperacion}>{TIPO_OPERACION[tipoOperacion]}</option>}
      </select>
    </Field>
  );
  const campoGuia = (
    <Field label={<>Guía de remisión / Doc.{clase === "recepciones" && <span className="text-danger"> *</span>}</>}>
      <Input value={guia} disabled={!(editable || (puedeOperar && (estado === "EN_REVISION" || estado === "LISTO")))} onChange={(e) => setGuia(e.target.value)} placeholder="001-0001234" className="h-9" />
    </Field>
  );
  const campoFecha = (
    <Field label="Fecha de traslado">
      <Input type="date" value={fechaTraslado} disabled={!editable} onChange={(e) => setFechaTraslado(e.target.value)} className="h-9" />
    </Field>
  );
  const campoProyecto = (
    <Field label={<>Proyecto <span className="text-danger">*</span></>}>
      <select
        className={selectCorp}
        value={proyectoId}
        disabled={!editable || (usuario?.rol === "ALMACENERO" && !!proyectoId)}
        onChange={(e) => {
          setProyectoId(e.target.value);
          setOrigenId(""); setDestinoId(""); setUbicOrigenId(""); setUbicDestinoId("");
          setLineas((ls) => ls.map((l) => ({ ...l, ubicOrigenId: "", ubicDestinoId: "", series: [] })));
        }}
        aria-label="Proyecto"
      >
        <option value="">Seleccionar proyecto…</option>
        {proyectos.filter((o) => o.activo || o.id === proyectoId).map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
      </select>
    </Field>
  );
  const campoSocio = (etiqueta: string, obligatorio = false) => (
    <Field label={<>{etiqueta}{obligatorio && <span className="text-danger"> *</span>}</>}>
      <Combo
        value={socioId}
        onChange={setSocioId}
        opciones={sociosDocumento.map((s) => ({ value: s.id, label: s.nombre, sub: s.ruc ?? undefined }))}
        disabled={!editable}
        placeholder="Seleccionar…"
        vacio="Sin socios. Créalos en Maestros → Socios"
        permitirVacio={obligatorio ? undefined : "— Ninguno —"}
        ariaLabel={etiqueta}
      />
    </Field>
  );

  return (
    <PageBody className="print:p-0">
      {/* ── Título y acciones ── */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link href={`/${clase}`} className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground print:hidden" aria-label={`Volver a ${cfg.titulo}`}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="truncate font-mono text-[18px] font-semibold tracking-tight">{doc?.referencia ?? cfg.nuevo}</h1>
          <StatusPill tone={ESTADO_DOC[estado].tone}>{ESTADO_DOC[estado].label}</StatusPill>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {conTransporte && (
            <Button size="sm" variant="outline" onClick={() => setVerTransporte(true)}>
              <Truck className="h-4 w-4" /> Transporte{transportista ? ` · ${transportista.nombre}` : ""}
            </Button>
          )}
          {(estado === "HECHO" || estado === "LISTO") && <Button size="sm" variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Imprimir</Button>}
          {puedeOperar && !esNuevo && ["BORRADOR", "EN_REVISION", "LISTO"].includes(estado) && (
            <Button size="sm" variant="ghost" className="text-destructive" disabled={!!trabajando} onClick={() => onAccion("cancelar")}>
              {trabajando === "cancelar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />} Cancelar
            </Button>
          )}
          {puedeOperar && (estado === "EN_REVISION" || estado === "LISTO") && (
            <Button size="sm" variant="outline" disabled={!!trabajando} onClick={() => onAccion("borrador")}>
              {trabajando === "borrador" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} Regresar a borrador
            </Button>
          )}
          {editable && esNuevo && pistoleo && (
            <Button size="sm" disabled={!!trabajando || faltaParaRevision.length > 0 || (ingresaDirecto && faltaParaValidar.length > 0)} title={faltaParaRevision[0] ?? (ingresaDirecto ? faltaParaValidar[0] : undefined)} onClick={onConfirmarPistoleo}>
              {trabajando === "confirmar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />} {ingresaDirecto ? "Confirmar e ingresar al stock" : "Confirmar"}
            </Button>
          )}
          {editable && (
            <Button size="sm" variant="outline" disabled={!!trabajando || erroresCabecera.length > 0} title={erroresCabecera[0]} onClick={onGuardar}>
              {trabajando === "guardar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar
            </Button>
          )}
          {editable && !esNuevo && (
            <Button size="sm" disabled={!!trabajando || faltaParaRevision.length > 0} title={faltaParaRevision[0]} onClick={() => onAccion("revision")}>
              {trabajando === "revision" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar a revisión
            </Button>
          )}
          {puedeOperar && puedeAprobar && estado === "EN_REVISION" && (
            <Button size="sm" disabled={!!trabajando} onClick={() => onAccion("aprobar")}>
              {trabajando === "aprobar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {pedidoTecnico ? "Despachar" : "Aprobar"}
            </Button>
          )}
          {puedeOperar && estado === "LISTO" && !confirmaTecnico && (
            <Button size="sm" disabled={!!trabajando || faltaParaValidar.length > 0} title={faltaParaValidar[0]} onClick={() => setConfirmarValidar(true)}>
              {trabajando === "validar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />} Validar
            </Button>
          )}
        </div>
      </div>

      {esNuevo && pistoleo && (
        <div className="mb-3 rounded-md border border-ok/30 bg-ok/10 px-3 py-2 text-[12.5px]">
          Llegaron <b>{lineas.reduce((n, l) => n + l.series.length, 0)} serie(s)</b> de Pistolear en {lineas.length} producto(s), ya puestas abajo.
          {" "}{faltaParaRevision.length
            ? <>Falta: <b>{faltaParaRevision[0]}</b>.</>
            : (usuario?.rol === "ADMIN" || usuario?.rol === "SUPERVISOR") && !guia.trim()
              ? <>Pulsa <b>Confirmar</b> (queda en revisión) o pon la guía de remisión y entra directo al stock.</>
              : <>Revisa y pulsa <b>{ingresaDirecto ? "Confirmar e ingresar al stock" : "Confirmar"}</b>.</>}
        </div>
      )}
      {doc?.tipoOperacion === "LIQUIDACION_OT" && (
        <div className="mb-3 rounded-md border border-info/30 bg-info/10 px-3 py-2 text-[12.5px]">
          Movimiento generado automáticamente por {(doc.ordenTrabajo ?? doc.ordenTrabajoRetiro)
            ? <Link href={`/liquidaciones/${(doc.ordenTrabajo ?? doc.ordenTrabajoRetiro)!.id}`} className="font-semibold text-primary hover:underline">la liquidación de la SOT {(doc.ordenTrabajo ?? doc.ordenTrabajoRetiro)!.numero}</Link>
            : <>la liquidación de la SOT {doc.documento ?? ""}</>}. Solo se corrige reabriendo esa liquidación.
        </div>
      )}
      {estado === "HECHO" && (
        <div className="mb-3 rounded-md border border-ok/30 bg-ok/10 px-3 py-2 text-[12.5px]">
          Validado el {fechaDoc(doc?.validadoEn)}{doc?.usuario ? ` · registrado por ${doc.usuario}` : ""}. El stock ya se actualizó.
        </div>
      )}
      {estado === "CANCELADO" && <div className="mb-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px]">Documento cancelado. No movió stock.</div>}
      {estado === "EN_REVISION" && (
        <div className="mb-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px]">
          {pedidoTecnico
            ? <>Solicitud de reabastecimiento de <b>{doc?.usuario ?? "el técnico"}</b>. Prepara el material{doc?.items.some((i) => prodPorId.get(i.productoId)?.requiereSerie) ? " (los equipos con serie: regrésalo a borrador y escanea las series)" : ""} y pulsa <b>Despachar</b> al entregarlo.</>
            : <>En revisión: solo lectura. {puedeAprobar ? "Revísalo y pulsa Aprobar, o regrésalo a borrador para corregirlo." : "Un supervisor o administrador debe aprobarlo."}</>}
        </div>
      )}
      {estado === "LISTO" && (
        <div className="mb-3 rounded-md border border-info/30 bg-info/10 px-3 py-2 text-[12.5px]">
          {confirmaTecnico
            ? <>{pedidoTecnico ? "Despachado" : "Aprobado"}. <b>{confirmaTecnico}</b> debe confirmar desde su celular que lo recibió; recién ahí se mueve el stock. Nadie más puede validarlo.</>
            : "Aprobado. Al pulsar Validar se moverá el stock."}
        </div>
      )}

      {/* ── Cabecera ── */}
      <section className="mb-3 rounded-lg border border-border bg-card p-4">
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
          {clase === "recepciones" && (
            <>
              {campoTipo}{campoProyecto}{campoAlmacen("destino", "Almacén destino")}{campoUbicacion("destino", "Ubicación destino")}
              {campoGuia}{campoFecha}
              <Field label="Número de pedido / OC">
                <Input value={numeroPedido} disabled={!editable} onChange={(e) => setNumeroPedido(e.target.value)} placeholder="OC-2026-001" className="h-9" />
              </Field>
              {campoSocio("Cliente / Proveedor")}
            </>
          )}
          {clase === "transferencias" && (
            <>
              {campoTipo}{campoProyecto}{campoGuia}{campoFecha}
              {campoAlmacen("origen", "Almacén origen")}{campoUbicacion("origen", "Ubicación origen")}{campoAlmacen("destino", "Almacén destino")}{campoUbicacion("destino", "Ubicación destino")}
            </>
          )}
          {clase === "salidas" && (
            <>
              {campoTipo}{campoProyecto}{campoAlmacen("origen", "Almacén origen")}{campoUbicacion("origen", "Ubicación origen")}
              {campoGuia}{campoFecha}
              {campoSocio("Cliente", tipoOperacion === "DEVOLUCION_CLIENTE")}
            </>
          )}
          {esAjuste && (
            <>
              <Field label={<>Sentido del ajuste <span className="text-danger">*</span></>}>
                <select
                  className={selectCorp}
                  value={sentido}
                  disabled={!editable}
                  onChange={(e) => {
                    const s = e.target.value as "INGRESO" | "SALIDA";
                    const alm = s === "INGRESO" ? origenId : destinoId;
                    setSentido(s);
                    if (s === "INGRESO") { setDestinoId(alm); setOrigenId(""); } else { setOrigenId(alm); setDestinoId(""); }
                    setLineas((ls) => ls.map((l) => ({ ...l, ubicOrigenId: "", ubicDestinoId: "", series: [] })));
                  }}
                >
                  <option value="SALIDA">Salida (−) · resta stock</option>
                  <option value="INGRESO">Ingreso (+) · suma stock</option>
                </select>
              </Field>
              <Field label={<>Motivo <span className="text-danger">*</span></>}>
                <select className={selectCorp} value={motivo} disabled={!editable} onChange={(e) => setMotivo(e.target.value as MotivoAjusteDoc)}>
                  <option value="">Seleccionar motivo</option>
                  {(Object.keys(MOTIVO_AJUSTE) as MotivoAjusteDoc[]).map((m) => <option key={m} value={m}>{MOTIVO_AJUSTE[m]}</option>)}
                </select>
              </Field>
              {campoAlmacen(sentido === "SALIDA" ? "origen" : "destino", "Almacén afectado")}
              {campoUbicacion(sentido === "SALIDA" ? "origen" : "destino", "Ubicación afectada")}
              {campoProyecto}{campoFecha}
            </>
          )}
        </div>
        <div className="mt-3 grid gap-x-4 gap-y-3 border-t border-border pt-3 md:grid-cols-2">
          <Field label="Instrucciones de operaciones">
            <Textarea rows={2} value={instrucciones} disabled={!editable} onChange={(e) => setInstrucciones(e.target.value)} placeholder="Instrucciones…" className="min-h-0 text-[13px]" />
          </Field>
          <Field label="Observaciones de almacén">
            <Textarea rows={2} value={observacion} disabled={!editable} onChange={(e) => setObservacion(e.target.value)} placeholder="Observaciones…" className="min-h-0 text-[13px]" />
          </Field>
        </div>
      </section>

      {/* ── Productos ── */}
      <div className={cn("grid gap-3", editable && !esNuevo && "lg:grid-cols-[300px_1fr]")}>
        {editable && !esNuevo && (
          <aside className="flex max-h-[560px] flex-col rounded-lg border border-border bg-card print:hidden">
            <div className="space-y-2 border-b border-border p-2.5">
              <p className="text-[12px] font-semibold">Añadir productos</p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar SKU o nombre…" className="h-8 pl-8" />
              </div>
              {tieneOrigen && origenId && (
                <p className="text-[11.5px] text-muted-foreground">Solo lo que hay en <span className="font-mono font-semibold text-foreground">{rutaDe(origen, ubicOrigenId) || "el almacén de origen"}</span></p>
              )}
            </div>
            <ul className="flex-1 overflow-y-auto scroll-thin p-1">
              {tieneOrigen && !origenId && <li className="px-2 py-6 text-center text-[12px] text-muted-foreground">Elige primero el almacén</li>}
              {(!tieneOrigen || origenId) && candidatos.length === 0 && <li className="px-2 py-6 text-center text-[12px] text-muted-foreground">{tieneOrigen ? "No hay stock en esta ubicación" : "Sin productos"}</li>}
              {(!tieneOrigen || origenId) && candidatos.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => agregar(p)}
                    className={cn("flex w-full items-start justify-between gap-2 rounded-md border-l-2 px-2 py-1.5 text-left transition-colors hover:bg-accent",
                      p.requiereSerie ? "border-l-chart-4" : "border-l-ok")}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[12.5px] font-medium">{p.nombre}</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="font-mono">{p.sku}</span>
                        {p.requiereSerie && <span className="text-chart-4">Por serie</span>}
                      </span>
                    </span>
                    {tieneOrigen && <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-muted-foreground">{stock.get(`${ubicOrigenId}|${p.id}`) ?? 0}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}

        <section className="min-w-0 rounded-lg border border-border bg-card">
          <header className="flex items-center justify-between border-b border-border px-3 py-2.5">
            <p className="text-[12.5px] font-semibold">Productos a mover ({lineas.length})</p>
            <span className="text-[12px] text-muted-foreground tabular-nums">
              {totalUnidades.toLocaleString("es-PE")} unidades{totalValor > 0 && ` · S/ ${totalValor.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </header>
          {lineas.length === 0 ? (
            <p className="px-3 py-12 text-center text-[12.5px] text-muted-foreground">
              {esNuevo
                ? <>Completa la cabecera y pulsa <strong className="text-foreground">Guardar</strong>: el documento queda en borrador y entonces podrás añadir los materiales{tieneOrigen ? " del almacén de origen" : ""}.</>
                : editable ? "Busca y agrega productos desde el panel izquierdo." : "Este documento no tiene productos."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead className="bg-surface">
                  <tr className="border-b border-border text-left text-[11.5px] font-semibold text-muted-foreground">
                    <th className="h-9 px-3">SKU</th>
                    <th className="px-3">Producto</th>
                    <th className="px-3">UdM</th>
                    <th className="px-3">Rastreo</th>
                    {tieneOrigen && <th className="px-3">Origen</th>}
                    {tieneDestino && <th className="px-3">Destino</th>}
                    {tieneOrigen && editable && <th className="px-3 text-right">Disp.</th>}
                    {clase === "recepciones" && <th className="px-3 text-right">P. unitario</th>}
                    <th className="px-3 text-right">Cant.</th>
                    <th className="px-3 text-right">Trazab.</th>
                    {editable && <th className="w-8" />}
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l) => {
                    const p = prodPorId.get(l.productoId);
                    if (!p) return null;
                    const disp = disponible(l);
                    const selUbic = (lado: "O" | "D") => {
                      const alm = lado === "O" ? origen : destino;
                      const actual = lado === "O" ? ubicLineaO(l) : ubicLineaD(l);
                      if (!editable) return <span className="font-mono text-[11.5px] font-semibold">{rutaDe(alm, actual) || "—"}</span>;
                      return (
                        <select
                          className={cn(selectCorp, "h-7 min-w-[130px] font-mono text-[11.5px]")}
                          value={actual}
                          onChange={(e) => actualizarLinea(l.key, lado === "O" ? { ubicOrigenId: e.target.value, series: [], cantidad: p.requiereSerie ? 0 : l.cantidad } : { ubicDestinoId: e.target.value })}
                          aria-label={`Ubicación de ${lado === "O" ? "origen" : "destino"} de ${p.nombre}`}
                        >
                          {ubicsDe(alm).map((u) => <option key={u.id} value={u.id}>{u.ruta}</option>)}
                        </select>
                      );
                    };
                    return (
                      <tr key={l.key} className="border-b border-border/70 last:border-0">
                        <td className="px-3 py-1.5 font-mono text-[11.5px] text-muted-foreground">{p.sku}</td>
                        <td className="px-3 py-1.5 font-medium">{p.nombre}</td>
                        <td className="px-3 py-1.5 text-muted-foreground">{p.udm ?? "UNIDADES"}</td>
                        <td className="px-3 py-1.5">{p.requiereSerie ? <StatusPill tone="violet">Por serie</StatusPill> : <StatusPill tone="neutral">Sin rastreo</StatusPill>}</td>
                        {tieneOrigen && <td className="px-3 py-1.5">{selUbic("O")}</td>}
                        {tieneDestino && <td className="px-3 py-1.5">{selUbic("D")}</td>}
                        {tieneOrigen && editable && <td className={cn("px-3 py-1.5 text-right tabular-nums", l.cantidad > disp ? "text-danger" : "text-muted-foreground")}>{disp}</td>}
                        {clase === "recepciones" && (
                          <td className="px-3 py-1.5 text-right">
                            <span className="tabular-nums" title={editable ? "El precio se cambia en Maestros → Productos" : undefined}>
                              {precioDe(l) != null ? `S/ ${precioDe(l)!.toFixed(2)}` : "—"}
                            </span>
                          </td>
                        )}
                        <td className="px-3 py-1.5 text-right">
                          {editable && !p.requiereSerie ? (
                            <Input
                              type="number" min={1} step={1} value={l.cantidad || ""}
                              onChange={(e) => actualizarLinea(l.key, { cantidad: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
                              className={cn("ml-auto h-7 w-20 text-right tabular-nums", tieneOrigen && l.cantidad > disp && "border-danger")}
                              aria-label={`Cantidad de ${p.nombre}`}
                            />
                          ) : <span className="font-semibold tabular-nums">{l.cantidad}</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          {!p.requiereSerie ? <span className="text-muted-foreground">—</span> : (
                            <button type="button" onClick={() => setSeriesDe(l.key)} className="inline-flex" aria-label={`Series de ${p.nombre}`}>
                              <StatusPill tone={l.series.length === l.cantidad && l.cantidad > 0 ? "ok" : "warn"}>
                                {l.series.length === l.cantidad && l.cantidad > 0 ? "✓ " : ""}{l.series.length}/{l.cantidad}
                              </StatusPill>
                            </button>
                          )}
                        </td>
                        {editable && (
                          <td className="px-1 py-1.5">
                            <button type="button" onClick={() => quitar(l.key)} className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-danger" aria-label={`Quitar ${p.nombre}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {((editable && faltaParaRevision.length > 0) || (estado === "LISTO" && faltaParaValidar.length > 0)) && lineas.length > 0 && (
            <ul className="border-t border-border px-3 py-2 text-[12px] text-warn print:hidden">
              {(editable ? faltaParaRevision : faltaParaValidar).slice(0, 5).map((p) => <li key={p}>• {p}</li>)}
            </ul>
          )}
        </section>
      </div>

      {/* Series */}
      {seriesDe && lineaSeries && (
        tieneOrigen ? (
          <DialogoSeriesExistentes
            producto={prodPorId.get(lineaSeries.productoId)!}
            almacenId={origenId}
            ubicacionId={ubicLineaO(lineaSeries)}
            excluirDocumentoId={id}
            ruta={rutaDe(origen, ubicLineaO(lineaSeries))}
            seleccion={lineaSeries.series}
            ocupadas={new Set(lineas.filter((x) => x.key !== lineaSeries.key).flatMap((x) => x.series))}
            soloLectura={!editable}
            onCerrar={() => setSeriesDe(null)}
            onAceptar={(series) => { actualizarLinea(lineaSeries.key, { series, cantidad: series.length }); setSeriesDe(null); }}
          />
        ) : (
          <DialogoSeriesNuevas
            producto={prodPorId.get(lineaSeries.productoId)!}
            seleccion={lineaSeries.series}
            ocupadas={new Set(lineas.filter((x) => x.key !== lineaSeries.key).flatMap((x) => x.series))}
            soloLectura={!editable}
            onCerrar={() => setSeriesDe(null)}
            onAceptar={(series) => { actualizarLinea(lineaSeries.key, { series, cantidad: series.length }); setSeriesDe(null); }}
          />
        )
      )}

      {/* Transporte */}
      <Dialog open={verTransporte} onOpenChange={setVerTransporte}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-[15px]">Datos de transporte</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <Field label="Transportista">
              <Combo
                value={transportistaId}
                onChange={setTransportistaId}
                opciones={transportistas.map((s) => ({ value: s.id, label: s.nombre, sub: s.ruc ?? undefined }))}
                disabled={!editable}
                permitirVacio="— Sin transportista —"
                vacio="Sin transportistas. Créalos en Maestros → Socios"
                ariaLabel="Transportista"
              />
            </Field>
            <div className="grid grid-cols-[120px_1fr] gap-3">
              <Field label="Placa"><Input value={placa} disabled={!editable} onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder="ABC-123" className="h-9 font-mono" /></Field>
              <Field label="Conductor"><Input value={conductor} disabled={!editable} onChange={(e) => setConductor(e.target.value)} placeholder="Nombre del conductor" className="h-9" /></Field>
            </div>
            {editable && <p className="text-[11.5px] text-muted-foreground">Se guarda junto con el documento al pulsar Guardar.</p>}
          </div>
          <DialogFooter><Button size="sm" onClick={() => setVerTransporte(false)}>Listo</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmar validación */}
      <AlertDialog open={confirmarValidar} onOpenChange={setConfirmarValidar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar validación</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Seguro que deseas validar {doc?.referencia ? `«${doc.referencia}»` : "este documento"}? Esto ejecutará los movimientos de stock y ya no se podrá editar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmarValidar(false); onAccion("validar"); }}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageBody>
  );
}

// ─────────── Series que ya están en la ubicación de origen ───────────
export function DialogoSeriesExistentes({
  producto, almacenId, ubicacionId, ruta, seleccion, ocupadas, soloLectura, onCerrar, onAceptar, excluirDocumentoId,
}: {
  producto: Producto; almacenId: string; ubicacionId: string; ruta: string; seleccion: string[]; ocupadas: Set<string>;
  /** Documento actual: sus series no cuentan como reservadas */
  excluirDocumentoId?: string;
  soloLectura: boolean; onCerrar: () => void; onAceptar: (series: string[]) => void;
}) {
  const [disponibles, setDisponibles] = useState<{ serie: string }[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set(seleccion));
  const [filtro, setFiltro] = useState("");
  const [pegado, setPegado] = useState("");

  useEffect(() => {
    if (soloLectura) return;
    // Solo series disponibles: las reservadas en otros documentos no se pueden elegir
    api<{ equipos: { serie: string }[] }>(`/api/v1/equipos?almacenId=${almacenId}&productoId=${producto.id}&ubicacionId=${ubicacionId}&disponibles=1${excluirDocumentoId ? `&excluir=${excluirDocumentoId}` : ""}`)
      .then((r) => setDisponibles(r.equipos.filter((e) => !ocupadas.has(e.serie))))
      .catch((e) => { avisar(e, "No se pudieron cargar las series"); setDisponibles([]); });
     
  }, [almacenId, ubicacionId, producto.id, soloLectura]);

  const visibles = (disponibles ?? []).filter((e) => !filtro || e.serie.includes(filtro.trim().toUpperCase()));
  const setDisp = useMemo(() => new Set((disponibles ?? []).map((e) => e.serie)), [disponibles]);
  const aplicarPegado = () => {
    const lista = extraerSeries(pegado);
    const validas = lista.filter((s) => setDisp.has(s));
    const invalidas = lista.filter((s) => !setDisp.has(s));
    setMarcadas((m) => new Set([...m, ...validas]));
    setPegado("");
    if (invalidas.length) toast({ title: `${invalidas.length} serie(s) no están en ${ruta}`, description: invalidas.slice(0, 5).join(", ") + (invalidas.length > 5 ? "…" : ""), variant: "destructive" });
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Series · {producto.nombre}</DialogTitle>
          <p className="text-[12px] text-muted-foreground">{soloLectura ? "Series incluidas en el documento" : `Disponibles en ${ruta}. Marca o escanea las que salen.`}</p>
        </DialogHeader>
        {soloLectura ? (
          <ul className="max-h-[360px] overflow-y-auto rounded-md border border-border font-mono text-[12px]">
            {seleccion.map((s) => <li key={s} className="border-b border-border/60 px-3 py-1.5 last:border-0">{s}</li>)}
          </ul>
        ) : (
          <>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <ScanLine className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={pegado} onChange={(e) => setPegado(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aplicarPegado(); } }} placeholder="Escanea o pega series y pulsa Enter" className="h-8 pl-8 font-mono" autoFocus />
              </div>
              <Input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar" className="h-8 w-28" />
            </div>
            <div className="flex items-center justify-between text-[12px] text-muted-foreground">
              <span>{marcadas.size} seleccionada(s) de {disponibles?.length ?? "…"}</span>
              <span className="flex gap-3">
                <button type="button" className="hover:text-foreground" onClick={() => setMarcadas(new Set(visibles.map((e) => e.serie)))}>Marcar visibles</button>
                <button type="button" className="hover:text-foreground" onClick={() => setMarcadas(new Set())}><RotateCcw className="mr-1 inline h-3 w-3" />Limpiar</button>
              </span>
            </div>
            <ul className="max-h-[320px] overflow-y-auto rounded-md border border-border">
              {disponibles === null && <li className="px-3 py-6 text-center text-[12px] text-muted-foreground"><Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />Cargando…</li>}
              {disponibles?.length === 0 && <li className="px-3 py-6 text-center text-[12px] text-muted-foreground">No hay series de este producto en {ruta}</li>}
              {visibles.slice(0, 500).map((e) => (
                <li key={e.serie} className="border-b border-border/60 last:border-0">
                  <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 font-mono text-[12px] hover:bg-accent/50">
                    <input type="checkbox" checked={marcadas.has(e.serie)} onChange={(ev) => setMarcadas((m) => { const n = new Set(m); if (ev.target.checked) n.add(e.serie); else n.delete(e.serie); return n; })} />
                    {e.serie}
                  </label>
                </li>
              ))}
              {visibles.length > 500 && <li className="px-3 py-2 text-[11.5px] text-muted-foreground">Mostrando 500 de {visibles.length}. Usa el filtro o escanea.</li>}
            </ul>
          </>
        )}
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCerrar}>{soloLectura ? "Cerrar" : "Cancelar"}</Button>
          {!soloLectura && <Button size="sm" onClick={() => onAceptar([...marcadas])}>Aceptar ({marcadas.size})</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────── Series nuevas que entran (recepciones / ajustes de ingreso) ───────────
function DialogoSeriesNuevas({
  producto, seleccion, ocupadas, soloLectura, onCerrar, onAceptar,
}: {
  producto: Producto; seleccion: string[]; ocupadas: Set<string>; soloLectura: boolean;
  onCerrar: () => void; onAceptar: (series: string[]) => void;
}) {
  const [texto, setTexto] = useState(seleccion.join("\n"));
  // Acepta pistola (una por línea) o las filas del Excel del operador: toma solo la columna de la serie
  const lista = extraerSeries(texto);
  const unicas = [...new Set(lista)];
  const repetidas = lista.length - unicas.length;
  const enOtraLinea = unicas.filter((s) => ocupadas.has(s));

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Series que ingresan · {producto.nombre}</DialogTitle>
          <p className="text-[12px] text-muted-foreground">Escanea con la pistola, pega las series una por línea o pega las filas del Excel del operador (se toma solo la serie; las MAC se completan después en Equipos y series). Se comprueba al validar que no existan ya en otro almacén.</p>
        </DialogHeader>
        <Textarea
          rows={12}
          value={texto}
          disabled={soloLectura}
          onChange={(e) => setTexto(e.target.value)}
          className="font-mono text-[12px]"
          autoFocus
          aria-label="Series nuevas"
        />
        <div className="flex flex-wrap gap-3 text-[12px]">
          <span className="font-semibold">{unicas.length} serie(s)</span>
          {repetidas > 0 && <span className="text-warn">{repetidas} repetida(s) se ignoran</span>}
          {enOtraLinea.length > 0 && <span className="text-danger">{enOtraLinea.length} ya están en otra línea</span>}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onCerrar}>{soloLectura ? "Cerrar" : "Cancelar"}</Button>
          {!soloLectura && <Button size="sm" disabled={enOtraLinea.length > 0} onClick={() => onAceptar(unicas)}>Aceptar ({unicas.length})</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
