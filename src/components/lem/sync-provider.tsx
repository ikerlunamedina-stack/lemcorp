"use client";

// SyncProvider — connects the Zustand store to the server so data is shared
// across all devices with the same device id.
//
// Strategy:
//   1. On mount, after the store has hydrated from localStorage, fetch the
//      latest snapshot from /api/sync and merge it in if it's newer than
//      what we have locally.
//   2. Subscribe to store changes and push a debounced snapshot to the server
//      every ~900ms after the last change.

import { useAuth } from "@/components/lem/auth-provider";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import {
  getDeviceId,
  pullFromServer,
  pushToServer,
  type SyncPayload,
} from "@/lib/sync";
import { CloudCheck, CloudOff, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

type SyncStatus = "idle" | "pushing" | "synced" | "error";

const DEBOUNCE_MS = 2000;
// Sin pull periódico — solo al cargar y al hacer cambios manuales
// (el pull cada 2min causaba peticiones constantes que saturaban la memoria)

function buildPayload(state: any): SyncPayload {
  return {
    products: state.products ?? [],
    equipos: state.equipos ?? [],
    entradas: state.entradas ?? [],
    despachos: state.despachos ?? [],
    notas: state.notas ?? [],
    recordatorios: state.recordatorios ?? [],
    notificaciones: state.notificaciones ?? [],
    miembros: state.miembros ?? [],
    empresa: state.empresa ?? {},
    settings: state.settings ?? {},
    pistoleoFilas: state.pistoleoFilas ?? [],
    pistoleoCampo: state.pistoleoCampo,
    pistoleoModelo: state.pistoleoModelo,
    pistoleoEstado: state.pistoleoEstado,
    pistoleoModeloSeleccionado: state.pistoleoModeloSeleccionado ?? "",
    horario: state.horario ?? [],
    memoriaIA: state.memoriaIA ?? [],
    bajoStockVisto: state.bajoStockVisto ?? 0,
    sesionUsuarioId: state.sesionUsuarioId ?? null,
    __syncedAt: Date.now(),
  };
}

export function SyncProvider({ children }: { children: React.ReactNode }) {
  // El técnico no usa los datos del sistema anterior (su API le está cerrada): no se le muestra el estado de sincronización
  const auth = useAuth();
  const esTecnico = auth.usuario?.rol === "TECNICO";
  // Solo la empresa del dueño (LEMCORP) usa los datos del sistema anterior; las demás empresas y el técnico, no
  const activo = !auth.cargando && !!auth.usuario?.empresaDuena && !esTecnico;
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [lastSync, setLastSync] = useState<number | null>(null);
  // ready=true means initial pull has completed and we can start subscribing.
  const [ready, setReady] = useState(false);
  const deviceIdRef = useRef<string>("");
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isApplyingRemote = useRef(false);

  // Initial pull — solo al cargar, SIN pull periódico
  useEffect(() => {
    if (!activo) return;
    const deviceId = getDeviceId();
    deviceIdRef.current = deviceId;

    // Marcar como ready inmediatamente (usar datos de localStorage)
    // El pull del servidor se hace en background sin bloquear
    setReady(true);

    const doPull = async () => {
      try {
        const result = await pullFromServer(deviceId);
        if (!result.ok) {
          setStatus("error");
          return;
        }
        if (result.payload) {
          const serverPayload = result.payload as any;
          const serverSyncedAt = Number(serverPayload.__syncedAt) || 0;
          const localSyncedAt = Number(localStorage.getItem("nuclon-synced-at")) || 0;

          // === PROTECCIÓN: NO sobrescribir datos locales con datos vacíos del servidor ===
          // Si el servidor tiene 0 productos Y 0 equipos, es un servidor vacío
          // (típico de Vercel donde SQLite se reinicia entre deploys).
          // En ese caso, NO sobrescribimos — el usuario podría tener datos locales importantes.
          const serverProducts = serverPayload.products ?? [];
          const serverEquipos = serverPayload.equipos ?? [];
          const cur = useStore.getState();
          const localHasData = cur.products.length > 0 || cur.equipos.length > 0;
          const serverIsEmpty = serverProducts.length === 0 && serverEquipos.length === 0;

          if (serverIsEmpty && localHasData) {
            // El servidor está vacío pero tenemos datos locales — hacer PUSH de nuestros datos
            // al servidor (para no perderlos) en lugar de sobrescribir con vacío
            console.log("[sync] Servidor vacío, datos locales presentes — preservando datos locales");
            setStatus("synced");
            // Forzar un push de los datos locales al servidor
            pushToServer(deviceId, {
              products: cur.products,
              equipos: cur.equipos,
              entradas: cur.entradas,
              despachos: cur.despachos,
              notas: cur.notas,
              recordatorios: cur.recordatorios,
              notificaciones: cur.notificaciones,
              miembros: cur.miembros,
              empresa: cur.empresa,
              settings: cur.settings,
              pistoleoFilas: cur.pistoleoFilas,
              pistoleoModeloSeleccionado: cur.pistoleoModeloSeleccionado,
              pistoleoCamposMarcados: cur.pistoleoCamposMarcados,
              horario: cur.horario,
              memoriaIA: cur.memoriaIA,
              bajoStockVisto: cur.bajoStockVisto,
              sesionUsuarioId: cur.sesionUsuarioId,
              __syncedAt: Date.now(),
            } as any).catch(() => {});
            return;
          }

          // Apply server data if it's newer than what we have locally
          // PERO solo si el servidor tiene datos reales (no vacío)
          if (serverSyncedAt > localSyncedAt && !serverIsEmpty) {
            isApplyingRemote.current = true;
            try {
              useStore.setState({
                products: serverProducts,
                equipos: serverEquipos,
                entradas: serverPayload.entradas ?? [],
                despachos: serverPayload.despachos ?? [],
                notas: serverPayload.notas ?? [],
                recordatorios: serverPayload.recordatorios ?? [],
                notificaciones: serverPayload.notificaciones ?? [],
                miembros: serverPayload.miembros ?? [],
                empresa: serverPayload.empresa ?? cur.empresa,
                settings: serverPayload.settings
                  ? { ...cur.settings, ...serverPayload.settings }
                  : cur.settings,
                pistoleoFilas: serverPayload.pistoleoFilas ?? [],
                pistoleoModeloSeleccionado: serverPayload.pistoleoModeloSeleccionado ?? cur.pistoleoModeloSeleccionado ?? "",
                pistoleoCamposMarcados: serverPayload.pistoleoCamposMarcados ?? cur.pistoleoCamposMarcados ?? ["serie"],
                horario: serverPayload.horario ?? [],
                memoriaIA: serverPayload.memoriaIA ?? [],
                bajoStockVisto: Number(serverPayload.bajoStockVisto) || 0,
                sesionUsuarioId: serverPayload.sesionUsuarioId ?? null,
              });
              localStorage.setItem("nuclon-synced-at", String(serverSyncedAt));
              setLastSync(Date.now());
            } finally {
              isApplyingRemote.current = false;
            }
          }
        }
        setStatus("synced");
      } catch {
        setStatus("error");
      }
    };

    // Pull después de 3 segundos (no bloquea el render inicial)
    const pullTimer = setTimeout(doPull, 3000);
    return () => clearTimeout(pullTimer);
  }, [activo]);

  // Subscribe to changes → debounced push (only after the first pull)
  useEffect(() => {
    if (!ready) return;
    const unsub = useStore.subscribe((state, prev) => {
      if (isApplyingRemote.current) return;
      // Quick equality check on top-level arrays to skip no-op updates
      // (prevents infinite push loops from re-renders).
      if (
        state.products === prev.products &&
        state.equipos === prev.equipos &&
        state.entradas === prev.entradas &&
        state.despachos === prev.despachos &&
        state.notas === prev.notas &&
        state.recordatorios === prev.recordatorios &&
        state.notificaciones === prev.notificaciones &&
        state.miembros === prev.miembros &&
        state.empresa === prev.empresa &&
        state.settings === prev.settings &&
        state.horario === prev.horario &&
        state.memoriaIA === prev.memoriaIA &&
        state.bajoStockVisto === prev.bajoStockVisto &&
        state.pistoleoFilas === prev.pistoleoFilas &&
        state.pistoleoModeloSeleccionado === prev.pistoleoModeloSeleccionado &&
        state.sesionUsuarioId === prev.sesionUsuarioId &&
        state.miembros === prev.miembros
      ) {
        return;
      }
      schedulePush();
    });
    return unsub;
  }, [ready]);

  const schedulePush = () => {
    if (pushTimer.current) clearTimeout(pushTimer.current);
    setStatus("pushing");
    pushTimer.current = setTimeout(async () => {
      const state = useStore.getState();
      const payload = buildPayload(state);
      const ts = payload.__syncedAt || Date.now();
      const result = await pushToServer(deviceIdRef.current, payload);
      if (result.ok) {
        localStorage.setItem("nuclon-synced-at", String(ts));
        setLastSync(Date.now());
        setStatus("synced");
      } else {
        setStatus("error");
      }
    }, DEBOUNCE_MS);
  };

  return (
    <>
      {children}
      {activo && <SyncIndicator status={status} lastSync={lastSync} />}
    </>
  );
}

function SyncIndicator({ status, lastSync }: { status: SyncStatus; lastSync: number | null }) {
  if (status === "idle") return null;
  const Icon =
    status === "synced" ? CloudCheck : status === "error" ? CloudOff : RefreshCw;
  const color =
    status === "synced"
      ? "text-emerald-500"
      : status === "error"
      ? "text-rose-500"
      : "text-muted-foreground";
  return (
    <div
      className={cn(
        "pointer-events-none fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] left-2 z-30 flex lg:bottom-12 items-center gap-1 rounded-full border border-border bg-card/85 px-2 py-0.5 text-[9px] font-medium shadow-sm backdrop-blur",
        color
      )}
      aria-hidden
      title={
        lastSync
          ? `Sincronizado: ${new Date(lastSync).toLocaleTimeString("es-PE")}`
          : "Sincronizando…"
      }
    >
      <Icon className={cn("h-3 w-3", status === "pushing" && "animate-spin")} />
      <span className="hidden sm:inline">
        {status === "synced" && lastSync
          ? `Sync ${new Date(lastSync).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}`
          : status === "pushing"
          ? "Sync…"
          : status === "error"
          ? "Sync error"
          : ""}
      </span>
    </div>
  );
}
