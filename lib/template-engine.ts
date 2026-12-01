import crypto from "crypto";
import { type Lead, type Resource } from "@/types/database";

const FALLBACK_GREETING: Record<string, string> = {
  en: "there",
  es: "equipo",
  pt: "equipe",
  de: "Team",
  fr: "équipe",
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
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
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
 * Renderiza asunto y cuerpo de plantilla reemplazando variables dinámicas
 * con fallbacks seguros (especialmente cuando first_name viene vacío de Mailerfind).
 */
export function renderEmailTemplate(params: {
  subject: string;
  body: string;
  lead: Pick<Lead, "id" | "first_name" | "email" | "preferred_language" | "instagram_handle"> & {
    company?: { name?: string | null } | null;
  };
  resource?: Pick<Resource, "resource_url" | "title"> | null;
}): { subject: string; html: string; unsubscribeUrl: string } {
  const { subject, body, lead, resource } = params;
  const lang = lead.preferred_language || "en";

  const firstName = lead.first_name?.trim() || FALLBACK_GREETING[lang] || "there";
  const companyName = lead.company?.name?.trim() || "your team";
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
  let renderedHtml = replaceVars(body);

  // Si la plantilla no incluye link de baja explícito, agregamos un pie discreto
  if (!body.includes("unsubscribe_url")) {
    const unsubText = UNSUBSCRIBE_LABEL[lang] || UNSUBSCRIBE_LABEL.en;
    renderedHtml += `\n<p style="margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8;">
  <a href="${unsubscribeUrl}" style="color: #94a3b8; text-decoration: underline;">${unsubText}</a>
</p>`;
  }

  return {
    subject: renderedSubject,
    html: renderedHtml,
    unsubscribeUrl,
  };
}
