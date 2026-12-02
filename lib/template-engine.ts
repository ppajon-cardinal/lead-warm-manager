import crypto from "crypto";
import { type Lead, type Resource } from "@/types/database";

const FALLBACK_GREETING: Record<string, string> = {
  en: "there",
  es: "equipo",
  pt: "pessoal",
  de: "Team",
  fr: "équipe",
};

const FALLBACK_COMPANY: Record<string, string> = {
  en: "your team",
  es: "su equipo",
  pt: "sua equipe",
  fr: "votre équipe",
  de: "Ihr Team",
};

const UNSUBSCRIBE_LABEL: Record<string, string> = {
  en: "If you prefer not to receive future emails from us, you can unsubscribe here.",
  es: "Si preferís no recibir más correos nuestros, podés darte de baja aquí.",
  pt: "Se preferir não receber mais e-mails nossos, você pode cancelar a inscrição aqui.",
  de: "Wenn Sie keine weiteren E-Mails erhalten möchten, können Sie sich hier abmelden.",
  fr: "Si vous ne souhaitez plus recevoir nos e-mails, vous pouvez vous désinscrire ici.",
};

function getSigningSecret(): string {
  return (
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.CRON_SECRET ||
    "dev-unsubscribe-secret-change-in-prod"
  );
}

/**
 * Genera un token firmado HMAC-SHA256 para el link de desuscripción
 */
export function createUnsubscribeToken(leadId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ lid: leadId, em: email.toLowerCase().trim() })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

/**
 * Verifica y decodifica un token de desuscripción
 */
export function verifyUnsubscribeToken(
  token: string
): { leadId: string; email: string } | null {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;

    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(payload)
      .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded?.lid || !decoded?.em) return null;
    return { leadId: String(decoded.lid), email: String(decoded.em).toLowerCase().trim() };
  } catch {
    return null;
  }
}

export function buildUnsubscribeUrl(leadId: string, email: string): string {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const token = createUnsubscribeToken(leadId, email);
  return `${baseUrl}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

/**
 * Convierte plantillas HTML o texto libre en texto plano limpio 1-a-1
 * sin etiquetas, estilos ni imágenes externas.
 */
export function htmlToCleanPlainText(input: string): string {
  let out = input
    // Quitar imágenes por completo
    .replace(/<img[^>]*>/gi, "")
    // Convertir enlaces <a href="url">label</a>
    .replace(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, label) => {
      const cleanLabel = String(label).replace(/<[^>]+>/g, "").trim();
      const cleanHref = String(href || "").trim();
      if (!cleanHref || cleanHref === "#") return cleanLabel;
      if (!cleanLabel || cleanLabel === cleanHref) return cleanHref;
      return `${cleanLabel}: ${cleanHref}`;
    })
    // Saltos de línea estructurales
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, "\n\n")
    // Quitar cualquier otra etiqueta HTML
    .replace(/<[^>]+>/g, "");

  // Decodificar entidades HTML comunes
  out = out
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&rarr;/gi, "->")
    .replace(/&mdash;/gi, "—");

  // Normalizar espacios por línea y evitar más de 2 saltos seguidos
  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Renderiza asunto y cuerpo de plantilla reemplazando variables dinámicas.
 * Devuelve tanto `text` (texto plano limpio 1-a-1) como `html` opcional.
 */
export function renderEmailTemplate(params: {
  subject: string;
  body: string;
  lead: Pick<Lead, "id" | "first_name" | "email" | "preferred_language" | "instagram_handle"> & {
    company?: { name?: string | null } | null;
  };
  resource?: Pick<Resource, "resource_url" | "title"> | null;
  includeUnsubscribeFooter?: boolean;
}): { subject: string; html: string; text: string; unsubscribeUrl: string } {
  const {
    subject,
    body,
    lead,
    resource,
    includeUnsubscribeFooter = false,
  } = params;
  const lang = lead.preferred_language || "en";

  const firstName = lead.first_name?.trim() || FALLBACK_GREETING[lang] || "there";
  const companyName =
    lead.company?.name?.trim() || FALLBACK_COMPANY[lang] || "your team";
  const resourceUrl = resource?.resource_url?.trim() || "";
  const instagramHandle = lead.instagram_handle ? `@${lead.instagram_handle}` : "";
  const unsubscribeUrl = buildUnsubscribeUrl(lead.id, lead.email);

  const replaceVars = (tpl: string) =>
    tpl
      .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
      .replace(/\{\{\s*company_name\s*\}\}/gi, companyName)
      .replace(/\{\{\s*resource_url\s*\}\}/gi, resourceUrl)
      .replace(/\{\{\s*instagram_handle\s*\}\}/gi, instagramHandle)
      .replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, unsubscribeUrl);

  const renderedSubject = replaceVars(subject);
  const replacedBody = replaceVars(body);

  // Construir versión texto plano 100% limpia
  let renderedText = htmlToCleanPlainText(replacedBody);

  // Construir versión HTML (preservando saltos si la plantilla es texto plano)
  const hasHtmlBlocks = /<(p|div|br|h1|h2|h3|table|ul|ol)\b/i.test(replacedBody);
  let renderedHtml = hasHtmlBlocks
    ? replacedBody
    : `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6;">${replacedBody
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n/g, "<br />")}</div>`;

  if (includeUnsubscribeFooter && !body.includes("unsubscribe_url")) {
    const unsubText = UNSUBSCRIBE_LABEL[lang] || UNSUBSCRIBE_LABEL.en;
    renderedText += `\n\n---\n${unsubText}\n${unsubscribeUrl}`;
    renderedHtml += `\n<p style="margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
  <a href="${unsubscribeUrl}" style="color: #94a3b8; text-decoration: underline;">${unsubText}</a>
</p>`;
  }

  return {
    subject: renderedSubject,
    html: renderedHtml,
    text: renderedText,
    unsubscribeUrl,
  };
}
