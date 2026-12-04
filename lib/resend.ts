import { Resend } from "resend";

const resendApiKey = process.env.RESEND_API_KEY;

if (!resendApiKey) {
  console.warn(
    "[Resend] Advertencia: RESEND_API_KEY no está definida en las variables de entorno."
  );
}

export const resend = new Resend(resendApiKey || "re_placeholder_dummy_key");

export const DEFAULT_FROM_EMAIL =
  process.env.RESEND_FROM_EMAIL || "Latincoming Receptivo <info@latincoming.com>";

export const DEFAULT_REPLY_TO_EMAIL =
  process.env.RESEND_REPLY_TO || undefined;

export interface SendEmailParams {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string | null;
  headers?: Record<string, string>;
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

  const {
    to,
    subject,
    html,
    text,
    from = DEFAULT_FROM_EMAIL,
    headers,
    tags,
  } = params;

  const resolvedReplyTo =
    params.replyTo === undefined
      ? DEFAULT_REPLY_TO_EMAIL
      : params.replyTo?.trim() || undefined;

  const payload: any = {
    from,
    to,
    subject,
  };

  if (text) payload.text = text;
  if (html) payload.html = html;
  if (!text && !html) payload.text = "";
  if (resolvedReplyTo) payload.replyTo = resolvedReplyTo;
  if (headers && Object.keys(headers).length > 0) payload.headers = headers;
  if (tags && tags.length > 0) payload.tags = tags;

  const result = await resend.emails.send(payload);

  if (result.error) {
    throw new Error(`Error al enviar con Resend: ${result.error.message}`);
  }

  return result.data;
}
