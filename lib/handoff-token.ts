import crypto from "crypto";

function getHandoffSecret(): string {
  return (
    process.env.HANDOFF_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.UNSUBSCRIBE_SECRET ||
    process.env.CRON_SECRET ||
    "dev-handoff-secret-change-in-prod"
  );
}

/**
 * Genera un token HMAC-SHA256 para que Comercial actualice un Lead derivado en 1 clic sin login.
 */
export function createHandoffToken(marketingLeadId: string): string {
  const payload = Buffer.from(JSON.stringify({ mlid: marketingLeadId })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getHandoffSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyHandoffToken(token: string): { marketingLeadId: string } | null {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;

    const expectedSig = crypto
      .createHmac("sha256", getHandoffSecret())
      .update(payload)
      .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded?.mlid) return null;
    return { marketingLeadId: String(decoded.mlid) };
  } catch {
    return null;
  }
}

export function buildHandoffFeedbackUrl(
  marketingLeadId: string,
  preset?: "contacted" | "quoted" | "won" | "lost" | "disqualified"
): string {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const token = createHandoffToken(marketingLeadId);
  const query = preset
    ? `?token=${encodeURIComponent(token)}&preset=${encodeURIComponent(preset)}`
    : `?token=${encodeURIComponent(token)}`;
  return `${baseUrl}/handoff${query}`;
}
