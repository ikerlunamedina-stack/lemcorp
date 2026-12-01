// Mensaje de invitación a Pirwa (usuario nuevo o nuevo acceso): lo usan el servidor (correo automático) y la
// pantalla Usuarios (copiar, abrir en el correo o en WhatsApp). La contraseña es temporal: al entrar se cambia.
export interface DatosInvitacion { nombre: string; empresa: string; usuario: string; email?: string | null; password: string; url: string; rol?: string; nuevo?: boolean }

export const ASUNTO_INVITACION = "Tu acceso a Pirwa";

export function mensajeInvitacion(d: DatosInvitacion): string {
  const primer = d.nombre.trim().split(/\s+/)[0] ?? d.nombre;
  const entrar = d.email ? `${d.usuario} (o tu correo ${d.email})` : d.usuario;
  return [
    `Hola, ${primer}.`,
    "",
    d.nuevo === false
      ? `Este es tu nuevo acceso a Pirwa (${d.empresa}). La contraseña anterior ya no sirve.`
      : `Te invitamos a Pirwa, el sistema de almacén de ${d.empresa}${d.rol ? `, con el rol ${d.rol}` : ""}.`,
    "",
    `Entra a: ${d.url}/login`,
    `Usuario: ${entrar}`,
    `Contraseña temporal: ${d.password}`,
    "",
    "Al entrar te pedirá cambiarla por una tuya (con letras y números).",
  ].join("\n");
}
