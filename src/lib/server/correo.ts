// Envío de correos (opcional). Si en .env / Vercel están RESEND_API_KEY y CORREO_REMITENTE (p. ej. "Pirwa <acceso@tudominio.com>",
// con el dominio verificado en resend.com), las invitaciones salen solas. Si no, devuelve false y la pantalla ofrece
// enviar el mensaje desde el correo o el WhatsApp del administrador.
export const correoConfigurado = () => !!process.env.RESEND_API_KEY && !!process.env.CORREO_REMITENTE;

export async function enviarCorreo(para: string, asunto: string, texto: string): Promise<boolean> {
  if (!correoConfigurado()) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.CORREO_REMITENTE, to: [para], subject: asunto, text: texto }),
    });
    return r.ok;
  } catch {
    return false;
  }
}
