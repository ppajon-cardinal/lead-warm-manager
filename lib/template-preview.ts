import { type Lead, type Resource } from "@/types/database";

export const FALLBACK_GREETING: Record<string, string> = {
  en: "there",
  es: "equipo",
  pt: "pessoal",
  de: "Team",
  fr: "équipe",
};

export const FALLBACK_COMPANY: Record<string, string> = {
  en: "your team",
  es: "su equipo",
  pt: "sua equipe",
  fr: "votre équipe",
  de: "Ihr Team",
};

export const UNSUBSCRIBE_LABEL: Record<string, string> = {
  en: "If you prefer not to receive future emails from us, you can unsubscribe here.",
  es: "Si preferís no recibir más correos nuestros, podés darte de baja aquí.",
  pt: "Se preferir não receber mais e-mails nossos, você pode cancelar a inscrição aqui.",
  de: "Wenn Sie keine weiteren E-Mails erhalten möchten, können Sie sich hier abmelden.",
  fr: "Si vous ne souhaitez plus recevoir nos e-mails, vous pouvez vous désinscrire ici.",
};

export type TemplatePreviewLead = Pick<
  Lead,
  "id" | "first_name" | "email" | "preferred_language" | "instagram_handle"
> & {
  last_name?: string | null;
  company?: { name?: string | null; country?: string | null } | null;
};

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

export function renderEmailTemplateCore(params: {
  subject: string;
  body: string;
  lead: TemplatePreviewLead;
  resource?: Pick<Resource, "resource_url" | "title"> | null;
  unsubscribeUrl?: string;
  includeUnsubscribeFooter?: boolean;
}): {
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
  resolvedVars: {
    firstName: string;
    companyName: string;
    resourceUrl: string;
    instagramHandle: string;
  };
} {
  const {
    subject,
    body,
    lead,
    resource,
    unsubscribeUrl = "",
    includeUnsubscribeFooter = false,
  } = params;
  const lang = lead.preferred_language || "en";

  const firstName = lead.first_name?.trim() || FALLBACK_GREETING[lang] || "there";
  const companyName =
    lead.company?.name?.trim() || FALLBACK_COMPANY[lang] || "your team";
  const resourceUrl = resource?.resource_url?.trim() || "";
  const instagramHandle = lead.instagram_handle ? `@${lead.instagram_handle}` : "";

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

  if (includeUnsubscribeFooter && unsubscribeUrl && !body.includes("unsubscribe_url")) {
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
    resolvedVars: {
      firstName,
      companyName,
      resourceUrl,
      instagramHandle,
    },
  };
}
