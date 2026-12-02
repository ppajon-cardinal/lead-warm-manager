export type InboundReplyType = "human" | "ooo" | "bounce";

export interface ClassificationResult {
  type: InboundReplyType;
  reason?: string;
  bouncedRecipient?: string;
}

const BOUNCE_SENDERS = /^(mailer-daemon|postmaster|mail-daemon|bounce|bounces|daemon)@/i;

const BOUNCE_SUBJECT_RE =
  /(undelivered mail|delivery status notification|mail delivery failed|returned mail|failure notice|undeliverable|delivery failure|message not delivered|error al entregar|no se pudo entregar)/i;

const OOO_SUBJECT_RE =
  /^(automatic reply|auto[:\s-]|out of office|ooo[:\s-]|respuesta autom[aá]tica|fuera de (la )?oficina|ausencia|resposta autom[aá]tica|aus[eê]ncia|f[eé]rias|r[eé]ponse automatique|absence|absent|abwesenheit|automatische antwort)/i;

const OOO_BODY_RE =
  /(out of (the )?office|currently away from|on (annual )?leave|on vacation|will be returning on|limited access to email|this is an automated (response|reply)|thank you for your email\. i am currently|fuera de (la )?oficina|actualmente (me encuentro )?de vacaciones|estoy de licencia|regresar[eé] el|regreso el|sin acceso (al|a) correo|respuesta autom[aá]tica|em f[eé]rias|ausente do escrit[oó]rio|retornarei|resposta autom[aá]tica|actuellement absent|en cong[eé]s|hors du bureau|r[eé]ponse automatique|nicht im (haus|b[uü]ro)|im urlaub|automatische antwort)/i;

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  if (!headers) return "";
  const target = key.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && v !== undefined) {
      return Array.isArray(v) ? v.join(" ") : String(v);
    }
  }
  return "";
}

export function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).toLowerCase().trim();
}

export function extractBouncedRecipientEmail(
  text: string,
  ignoreEmails: string[] = []
): string | undefined {
  const ignoreSet = new Set(ignoreEmails.map((e) => e.toLowerCase().trim()).filter(Boolean));

  const dsnPatterns = [
    /Final-Recipient:\s*(?:rfc822;)?\s*([^\s<>;"']+@[^\s<>;"']+)/i,
    /Original-Recipient:\s*(?:rfc822;)?\s*([^\s<>;"']+@[^\s<>;"']+)/i,
    /X-Failed-Recipients:\s*([^\s<>;"',]+@[^\s<>;"',]+)/i,
    /(?:to|for|address)\s+<?([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})>?/i,
  ];

  for (const re of dsnPatterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const candidate = m[1].toLowerCase().trim().replace(/[>.,;:]$/, "");
      if (!ignoreSet.has(candidate) && !BOUNCE_SENDERS.test(candidate)) {
        return candidate;
      }
    }
  }

  return undefined;
}

export function classifyIncomingEmail(params: {
  fromEmail: string;
  subject: string;
  text: string;
  headers?: Record<string, string | string[] | undefined>;
  ownAddresses?: string[];
}): ClassificationResult {
  const from = params.fromEmail.toLowerCase().trim();
  const subject = (params.subject || "").trim();
  const text = (params.text || "").trim();
  const headers = params.headers;

  // 1. Detectar rebotes DSN / MAILER-DAEMON
  const contentType = getHeaderValue(headers, "content-type").toLowerCase();
  if (
    BOUNCE_SENDERS.test(from) ||
    contentType.includes("delivery-status") ||
    BOUNCE_SUBJECT_RE.test(subject)
  ) {
    const bouncedRecipient = extractBouncedRecipientEmail(
      `${subject}\n${text}`,
      params.ownAddresses
    );
    return {
      type: "bounce",
      reason: "Notificación de rebote (DSN / MAILER-DAEMON)",
      bouncedRecipient,
    };
  }

  // 2. Detectar Out-of-Office / Auto-Reply por cabeceras RFC 3834 y Microsoft/Google
  const autoSubmitted = getHeaderValue(headers, "auto-submitted").toLowerCase().trim();
  if (autoSubmitted && autoSubmitted !== "no") {
    return {
      type: "ooo",
      reason: `Cabecera Auto-Submitted: ${autoSubmitted}`,
    };
  }

  const xAutoReply = getHeaderValue(headers, "x-autoreply").toLowerCase().trim();
  const xAutoRespond = getHeaderValue(headers, "x-autorespond").trim();
  if (xAutoReply === "yes" || Boolean(xAutoRespond)) {
    return {
      type: "ooo",
      reason: "Cabecera X-Autoreply / X-Autorespond",
    };
  }

  const xSuppress = getHeaderValue(headers, "x-auto-response-suppress").toLowerCase();
  if (xSuppress.includes("oof") || xSuppress.includes("all")) {
    return {
      type: "ooo",
      reason: `Cabecera X-Auto-Response-Suppress: ${xSuppress}`,
    };
  }

  const precedence = getHeaderValue(headers, "precedence").toLowerCase();
  if (precedence.includes("auto_reply")) {
    return {
      type: "ooo",
      reason: "Cabecera Precedence: auto_reply",
    };
  }

  // 3. Detectar Out-of-Office por asunto / texto en 5 idiomas
  if (OOO_SUBJECT_RE.test(subject)) {
    return {
      type: "ooo",
      reason: "Asunto de respuesta automática / Out of Office",
    };
  }

  if (OOO_BODY_RE.test(text.slice(0, 2000))) {
    return {
      type: "ooo",
      reason: "Texto de ausencia temporal / Out of Office",
    };
  }

  return { type: "human" };
}
