import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * Verifica firma Svix/Resend cuando RESEND_WEBHOOK_SECRET está configurado
 */
function verifyResendSignature(req: NextRequest, rawBody: string): boolean {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return true; // En desarrollo sin secreto configurado

  const svixId = req.headers.get("svix-id");
  const svixTimestamp = req.headers.get("svix-timestamp");
  const svixSignature = req.headers.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature) return false;

  // Rechazar timestamps con más de 5 minutos de diferencia
  const ts = parseInt(svixTimestamp, 10);
  if (Number.isNaN(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return false;
  }

  const secretKey = secret.startsWith("whsec_")
    ? Buffer.from(secret.slice(6), "base64")
    : Buffer.from(secret, "utf8");

  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = crypto
    .createHmac("sha256", secretKey)
    .update(signedContent)
    .digest("base64");

  const signatures = svixSignature.split(" ").map((s) => s.replace(/^v1,/, ""));
  return signatures.some((sig) => {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

/**
 * Webhook de Resend para tracking en tiempo real:
 * email.delivered | email.opened | email.clicked | email.bounced | email.complained
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  if (!verifyResendSignature(req, rawBody)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  try {
    const event = JSON.parse(rawBody);
    const type: string = event?.type || "";
    const data = event?.data || {};
    const resendEmailId: string | undefined = data.email_id;
    const recipientEmail: string | undefined = Array.isArray(data.to)
      ? data.to[0]?.toLowerCase?.().trim()
      : typeof data.to === "string"
        ? data.to.toLowerCase().trim()
        : undefined;

    if (!resendEmailId) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const nowIso = new Date().toISOString();

    // Buscar log de envío por resend_email_id
    const { data: logRow } = await supabaseAdmin
      .from("outreach_logs")
      .select("id, lead_id, status")
      .eq("resend_email_id", resendEmailId)
      .maybeSingle();

    if (logRow) {
      const updates: Record<string, unknown> = {};

      if (type === "email.delivered") {
        if (logRow.status === "sent") updates.status = "delivered";
        updates.delivered_at = nowIso;
      } else if (type === "email.opened") {
        if (!["clicked", "bounced"].includes(logRow.status)) updates.status = "opened";
        updates.opened_at = nowIso;
      } else if (type === "email.clicked") {
        if (logRow.status !== "bounced") updates.status = "clicked";
        updates.clicked_at = nowIso;
      } else if (type === "email.bounced") {
        updates.status = "bounced";
        updates.bounced_at = nowIso;
        updates.error_message = data.bounce?.message || "Hard bounce reportado por Resend";
      } else if (type === "email.complained") {
        updates.status = "bounced";
        updates.complained_at = nowIso;
        updates.error_message = "Queja de spam reportada por destinatario";
      }

      if (Object.keys(updates).length > 0) {
        await supabaseAdmin
          .from("outreach_logs")
          .update(updates)
          .eq("id", logRow.id);
      }
    }

    // Protección crítica de dominio: en rebote o queja de spam, suprimir y pausar inmediatamente
    if (type === "email.bounced" || type === "email.complained") {
      const reason = type === "email.complained" ? "complained" : "bounced";
      const targetLeadStatus = type === "email.complained" ? "unsubscribed" : "bounced";

      if (recipientEmail) {
        await supabaseAdmin
          .from("suppression_list")
          .upsert(
            [
              {
                email: recipientEmail,
                reason,
                source_note: `Resend webhook (${type})`,
              },
            ],
            { onConflict: "email" }
          );
      }

      if (logRow?.lead_id) {
        await supabaseAdmin
          .from("leads")
          .update({
            status: targetLeadStatus,
            validation_status: "suppressed",
            updated_at: nowIso,
          })
          .eq("id", logRow.lead_id);

        await supabaseAdmin
          .from("cadence_enrollments")
          .update({
            status: "bounced",
            updated_at: nowIso,
          })
          .eq("lead_id", logRow.lead_id)
          .eq("status", "active");
      }
    }

    return NextResponse.json({ ok: true, event: type });
  } catch (err: any) {
    console.error("[Webhook Resend] Error:", err);
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
