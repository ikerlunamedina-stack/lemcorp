"use client";
// Cambio de contraseña. Obligatorio tras recibir una contraseña temporal.
import { useState } from "react";
import { useAuth } from "@/components/lem/auth-provider";
import { AuthShell, BotonAuth, CampoPasswordAuth, PasoAuth, TituloAuth } from "@/components/lem/auth-shell";
import { problemaPassword } from "@/lib/auth-shared";

export default function CambiarPasswordPage() {
  const { usuario, cerrarSesion } = useAuth();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const problema = nueva ? problemaPassword(nueva, usuario?.usuario) : null;
  const noCoincide = confirmar.length > 0 && confirmar !== nueva;
  const obligatorio = usuario?.debeCambiarPassword;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problema || noCoincide) return;
    setError("");
    setEnviando(true);
    try {
      const r = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actual, nueva }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || `Error ${r.status}`);
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  };

  return (
    <AuthShell>
      <PasoAuth>
        <TituloAuth
          titulo={obligatorio ? `Hola${usuario?.nombre ? `, ${usuario.nombre.split(" ")[0]}` : ""}` : "Cambiar contraseña"}
          sub={obligatorio ? "Elige tu contraseña" : "Se cerrarán tus otras sesiones"}
        />
        <form onSubmit={enviar} className="space-y-3">
          <CampoPasswordAuth
            label={obligatorio ? "Contraseña temporal" : "Contraseña actual"}
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            autoComplete="current-password"
            autoFocus
            required
          />
          <CampoPasswordAuth
            label="Nueva contraseña"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            autoComplete="new-password"
            error={problema}
            ayuda="Mínimo 10 caracteres, con letras y números; nada fácil de adivinar"
            required
          />
          <CampoPasswordAuth
            label="Repite la nueva contraseña"
            value={confirmar}
            onChange={(e) => setConfirmar(e.target.value)}
            autoComplete="new-password"
            error={noCoincide ? "No coincide" : null}
            required
          />
          {error && <p role="alert" className="text-[12px] text-[#e2725b]">{error}</p>}
          <BotonAuth type="submit" cargando={enviando} disabled={!actual || !!problema || noCoincide || !confirmar}>Guardar contraseña</BotonAuth>
        </form>
        <div className="mt-5 flex justify-between text-[12.5px]">
          {!obligatorio ? <a href="/" className="text-[#6b6860] transition-colors hover:text-[#a19d94]">Volver</a> : <span />}
          <button type="button" onClick={() => void cerrarSesion()} className="text-[#6b6860] transition-colors hover:text-[#a19d94]">Cerrar sesión</button>
        </div>
      </PasoAuth>
    </AuthShell>
  );
}
