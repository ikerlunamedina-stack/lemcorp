"use client";
// Inicio de sesión: usuario o correo y contraseña en un solo paso, con la marca a la izquierda.
// Si todavía no existe ningún usuario, muestra la configuración inicial del primer administrador.
// ?vista=1 permite ver esta pantalla aunque el inicio de sesión esté desactivado (LOGIN_DESACTIVADO).
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { LockKeyhole, UserRound } from "lucide-react";
import { AuthShell, BotonAuth, CampoAuth, CampoPasswordAuth, PasoAuth, TituloAuth } from "@/components/lem/auth-shell";
import { problemaPassword } from "@/lib/auth-shared";
import { PirwaCargando } from "@/components/lem/pirwa-logo";

async function post(url: string, body: object) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}

/** Solo rutas internas para evitar redirecciones abiertas. */
function destinoSeguro(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

function FormLogin() {
  const params = useSearchParams();
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [olvido, setOlvido] = useState(false);
  const passRef = useRef<HTMLInputElement>(null);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuario.trim() || !password) return;
    setError("");
    setEnviando(true);
    try {
      const r = await post("/api/auth/login", { usuario: usuario.trim(), password });
      window.location.assign(r.debeCambiarPassword ? "/cambiar-password" : destinoSeguro(params.get("next")));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPassword("");
      setEnviando(false);
      passRef.current?.focus();
    }
  };

  return (
    <PasoAuth>
      <TituloAuth titulo="Bienvenido de vuelta" sub="Ingresa tu usuario y contraseña para continuar" />
      <form onSubmit={entrar} className="space-y-5">
        <CampoAuth
          label="Usuario o correo electrónico"
          icono={UserRound}
          placeholder="Tu usuario o correo"
          value={usuario}
          onChange={(e) => { setUsuario(e.target.value); if (error) setError(""); }}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
        <div>
          <CampoPasswordAuth
            ref={passRef}
            label="Contraseña"
            icono={LockKeyhole}
            placeholder="••••••••"
            value={password}
            onChange={(e) => { setPassword(e.target.value); if (error) setError(""); }}
            autoComplete="current-password"
            error={error || null}
          />
          <div className="mt-2.5 text-right text-[13px]">
            <button type="button" onClick={() => setOlvido((v) => !v)} className="text-[#a19d94] transition-colors hover:text-[#edecec]">¿Olvidaste tu contraseña?</button>
          </div>
          {olvido && (
            <p className="auth-entrada mt-2 rounded-lg border border-[#2e2b23] bg-[#221f18] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[#a19d94]">
              Pide a tu administrador que la restablezca desde <span className="text-[#edecec]">Sistema → Usuarios y roles</span>.
            </p>
          )}
        </div>
        <BotonAuth type="submit" cargando={enviando} disabled={!usuario.trim() || !password}>{enviando ? "Ingresando…" : "Ingresar"}</BotonAuth>
      </form>
      <p className="mt-6 text-center text-[13px] text-[#7a776f]">
        ¿No tienes cuenta? <span className="text-[#f0643a]">Pídela a tu administrador</span>
      </p>
    </PasoAuth>
  );
}

function FormSetup() {
  const [empresa, setEmpresa] = useState("");
  const [nombre, setNombre] = useState("");
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const problema = password ? problemaPassword(password, usuario) : null;
  const noCoincide = confirmar.length > 0 && confirmar !== password;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problema || noCoincide) return;
    setError("");
    setEnviando(true);
    try {
      await post("/api/auth/setup", { empresa, nombre, usuario, password });
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  };

  return (
    <PasoAuth>
      <TituloAuth titulo="Configura Pirwa" sub="Crea la cuenta del administrador para empezar" />
      <form onSubmit={enviar} className="space-y-3">
        <CampoAuth label="Empresa" placeholder="Nombre de tu empresa" value={empresa} onChange={(e) => setEmpresa(e.target.value)} autoFocus required />
        <CampoAuth label="Tu nombre" placeholder="Nombre y apellido" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
        <CampoAuth label="Usuario para entrar" placeholder="ej: iker.luna" value={usuario} onChange={(e) => setUsuario(e.target.value.toLowerCase())} autoCapitalize="none" autoComplete="username" spellCheck={false} required />
        <CampoPasswordAuth label="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" error={problema} ayuda="Mínimo 10 caracteres, con letras y números; nada fácil de adivinar" required />
        <CampoPasswordAuth label="Repite la contraseña" value={confirmar} onChange={(e) => setConfirmar(e.target.value)} autoComplete="new-password" error={noCoincide ? "No coincide" : null} required />
        {error && <p role="alert" className="text-[12px] text-[#e2725b]">{error}</p>}
        <BotonAuth type="submit" cargando={enviando} disabled={!!problema || noCoincide || !confirmar || !nombre || !usuario || !empresa}>
          Crear administrador y entrar
        </BotonAuth>
      </form>
      <p className="mt-5 text-[12px] leading-relaxed text-[#6b6860]">
        Esta cuenta podrá crear proyectos, almacenes y los usuarios del resto del equipo.
      </p>
    </PasoAuth>
  );
}

function LoginInner() {
  const params = useSearchParams();
  const [estado, setEstado] = useState<{ hayUsuarios: boolean } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/estado", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!j.ok) throw new Error(j.error || "No se pudo conectar");
        if (j.usuario && params.get("vista") !== "1") window.location.assign("/"); // ya tiene sesión
        else setEstado({ hayUsuarios: j.hayUsuarios });
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [params]);

  return (
    <AuthShell>
      {error ? (
        <p role="alert" className="text-[13px] text-[#e2725b]">No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.</p>
      ) : !estado ? (
        <div className="flex justify-center py-6"><PirwaCargando /></div>
      ) : estado.hayUsuarios ? (
        <FormLogin />
      ) : (
        <FormSetup />
      )}
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
