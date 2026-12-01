import { Resend } from "resend";

const resendApiKey = process.env.RESEND_API_KEY;

if (!resendApiKey) {
  console.warn(
    "[Resend] Advertencia: RESEND_API_KEY no está definida en las variables de entorno. Los envíos de email fallarán hasta que se configure."
  );
}

export const resend = new Resend(resendApiKey || "re_placeholder_dummy_key");

export const DEFAULT_FROM_EMAIL =
  process.env.RESEND_FROM_EMAIL || "Latincoming Receptivo <info@latincoming.com>";

export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  from?: string;
  replyTo?: string;
  tags?: { name: string; value: string }[];
}

/**
 * Helper seguro para enviar correos vía Resend capturando errores de configuración
 */
export async function sendEmailSafe(params: SendEmailParams) {
  if (!resendApiKey || resendApiKey.startsWith("re_placeholder")) {
    throw new Error(
      "No se puede enviar el email: RESEND_API_KEY no está configurada o es inválida."
    );
  }

  const { to, subject, html, from = DEFAULT_FROM_EMAIL, replyTo, tags } = params;

  const result = await resend.emails.send({
    from,
    to,
    subject,
    html,
    replyTo,
    tags,
  });

  if (result.error) {
    throw new Error(`Error al enviar con Resend: ${result.error.message}`);
  }

  return result.data;
}
