import { NextRequest, NextResponse } from "next/server";
import { extractEmailAddress } from "@/lib/reply-classifier";
import { processInboundMessage } from "@/lib/inbound-processor";

export const dynamic = "force-dynamic";

/**
 * Webhook de detección automática de respuestas entrantes.
 * Clasifica automáticamente entre respuesta humana real, Out-of-Office (pospone +4d)
 * y rebote NDR.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.INBOUND_WEBHOOK_SECRET;
  if (secret) {
    const authHeader = req.headers.get("authorization");
    const customHeader = req.headers.get("x-inbound-secret");
    if (authHeader !== `Bearer ${secret}` && customHeader !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const body = await req.json();
    const rawFrom = String(body?.from || body?.data?.from || "").trim();
    const subject = String(body?.subject || body?.data?.subject || "").trim();
    const text = String(body?.text || body?.body_text || body?.data?.text || "").trim();
    const provider = String(body?.provider || "webhook");
    const headers =
      body?.headers && typeof body.headers === "object" ? body.headers : undefined;

    if (!rawFrom) {
      return NextResponse.json({ ok: false, error: "Campo 'from' requerido" }, { status: 400 });
    }

    const fromEmail = extractEmailAddress(rawFrom);
    const result = await processInboundMessage({
      fromEmail,
      subject,
      text,
      provider,
      headers,
      ownAddresses: [
        extractEmailAddress(process.env.RESEND_FROM_EMAIL || ""),
        process.env.IMAP_USER || "",
      ].filter(Boolean),
    });

    if (!result.matched) {
      return NextResponse.json({
        ok: true,
        matched: false,
        classification: result.classification,
        message: `Remitente ${result.targetEmail || fromEmail} no figura en la base de leads.`,
      });
    }

    return NextResponse.json({
      ok: true,
      matched: true,
      classification: result.classification,
      actionTaken: result.actionTaken,
      leadId: result.leadId,
      email: result.targetEmail || fromEmail,
      cadencePaused: result.actionTaken === "paused_as_replied",
    });
  } catch (err: any) {
    console.error("[Webhook Inbound Reply] Error:", err);
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
