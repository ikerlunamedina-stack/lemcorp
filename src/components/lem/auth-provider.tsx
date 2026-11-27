"use client";
// Sesión real del usuario (Fase 2). Carga /api/auth/me y aplica los permisos del
// rol al store para que el menú y las pantallas antiguas respeten el rol del servidor.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { permisosDeRol, type UsuarioSesion } from "@/lib/auth-shared";
import { PERMISOS_POR_ROL } from "@/lib/types";
import { useStore } from "@/lib/store";

interface AuthCtx {
  usuario: UsuarioSesion | null;
  cargando: boolean;
  recargar: () => Promise<void>;
  cerrarSesion: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  usuario: null,
  cargando: true,
  recargar: async () => {},
  cerrarSesion: async () => {},
});

const SIN_SESION = new Set(["/login"]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  const [cargando, setCargando] = useState(true);
  const setPermisosServidor = useStore((s) => s.setPermisosServidor);

  const recargar = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/me", { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      const u: UsuarioSesion | null = j?.usuario ?? null;
      setUsuario(u);
      setPermisosServidor(u ? permisosDeRol(u.rol, PERMISOS_POR_ROL) : null);
    } catch {
      setUsuario(null);
    } finally {
      setCargando(false);
    }
  }, [setPermisosServidor]);

  useEffect(() => {
    if (SIN_SESION.has(pathname ?? "")) {
       
      setCargando(false);
      return;
    }
    void recargar();
  }, [pathname, recargar]);

  const cerrarSesion = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setPermisosServidor(null);
    window.location.assign("/login");
  }, [setPermisosServidor]);

  return <Ctx.Provider value={{ usuario, cargando, recargar, cerrarSesion }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}
