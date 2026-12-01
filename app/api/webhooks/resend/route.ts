import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";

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

    // Buscar log de envío por resend_email_id
    const { rows: logRows } = await query<{
      id: string;
      lead_id: string;
      status: string;
    }>(
      "SELECT id, lead_id, status FROM outreach_logs WHERE resend_email_id = $1 LIMIT 1",
      [resendEmailId]
    );
    const logRow = logRows[0];

    await withTransaction(async (client) => {
      if (logRow) {
        const setClauses: string[] = [];
        const params: any[] = [];

        const pushUpdate = (col: string, val: unknown) => {
          params.push(val);
          setClauses.push(`${col} = $${params.length}`);
        };

        if (type === "email.delivered") {
          if (logRow.status === "sent") pushUpdate("status", "delivered");
          pushUpdate("delivered_at", new Date().toISOString());
        } else if (type === "email.opened") {
          if (!["clicked", "bounced"].includes(logRow.status)) pushUpdate("status", "opened");
          pushUpdate("opened_at", new Date().toISOString());
        } else if (type === "email.clicked") {
          if (logRow.status !== "bounced") pushUpdate("status", "clicked");
          pushUpdate("clicked_at", new Date().toISOString());
        } else if (type === "email.bounced") {
          pushUpdate("status", "bounced");
          pushUpdate("bounced_at", new Date().toISOString());
          pushUpdate(
            "error_message",
            data.bounce?.message || "Hard bounce reportado por Resend"
          );
        } else if (type === "email.complained") {
          pushUpdate("status", "bounced");
          pushUpdate("complained_at", new Date().toISOString());
          pushUpdate("error_message", "Queja de spam reportada por destinatario");
        }

        if (setClauses.length > 0) {
          params.push(logRow.id);
          await client.query(
            `UPDATE outreach_logs SET ${setClauses.join(", ")} WHERE id = $${params.length}`,
            params
          );
        }
      }

      // Protección crítica de dominio: en rebote o queja de spam, suprimir y pausar inmediatamente
      if (type === "email.bounced" || type === "email.complained") {
        const reason = type === "email.complained" ? "complained" : "bounced";
        const targetLeadStatus = type === "email.complained" ? "unsubscribed" : "bounced";

        if (recipientEmail) {
          await client.query(
            `INSERT INTO suppression_list (email, reason, source_note)
             VALUES ($1, $2, $3)
             ON CONFLICT (email) DO UPDATE SET
               reason = EXCLUDED.reason,
               source_note = EXCLUDED.source_note`,
            [recipientEmail, reason, `Resend webhook (${type})`]
          );
        }

        if (logRow?.lead_id) {
          await client.query(
            `UPDATE leads
             SET status = $1, validation_status = 'suppressed', updated_at = now()
             WHERE id = $2`,
            [targetLeadStatus, logRow.lead_id]
          );

          await client.query(
            `UPDATE cadence_enrollments
             SET status = 'bounced', updated_at = now()
             WHERE lead_id = $1 AND status = 'active'`,
            [logRow.lead_id]
          );
        }
      }
    });

    return NextResponse.json({ ok: true, event: type });
  } catch (err: any) {
    console.error("[Webhook Resend] Error:", err);
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
