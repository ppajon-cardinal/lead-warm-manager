import crypto from "crypto";
import { type Lead, type Resource } from "@/types/database";
import {
  htmlToCleanPlainText,
  renderEmailTemplateCore,
} from "@/lib/template-preview";

export { htmlToCleanPlainText };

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
  const unsubscribeUrl = buildUnsubscribeUrl(params.lead.id, params.lead.email);
  const { subject, html, text } = renderEmailTemplateCore({
    ...params,
    unsubscribeUrl,
  });

  return {
    subject,
    html,
    text,
    unsubscribeUrl,
  };
}
