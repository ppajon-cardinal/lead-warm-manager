import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";

export const dynamic = "force-dynamic";

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).toLowerCase().trim();
}

/**
 * Webhook de detección automática de respuestas entrantes.
 * Compatible con Cloudflare Email Routing Worker (gratis) o Resend Inbound.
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

    if (!rawFrom) {
      return NextResponse.json({ ok: false, error: "Campo 'from' requerido" }, { status: 400 });
    }

    const fromEmail = extractEmailAddress(rawFrom);

    // Buscar el lead por email
    const { rows: leadRows } = await query<{ id: string; email: string; status: string }>(
      "SELECT id, email, status FROM leads WHERE email = $1 LIMIT 1",
      [fromEmail]
    );
    const lead = leadRows[0];

    if (!lead) {
      return NextResponse.json({
        ok: true,
        matched: false,
        message: `Remitente ${fromEmail} no figura en la base de leads.`,
      });
    }

    const nextStatus = ["assigned_to_sales", "added_to_master"].includes(lead.status)
      ? lead.status
      : "replied";

    await withTransaction(async (client) => {
      // 1. Registrar la respuesta en lead_replies
      await client.query(
        `INSERT INTO lead_replies (lead_id, from_email, subject, body_text, provider, received_at)
         VALUES ($1, $2, $3, $4, $5, now())`,
        [lead.id, fromEmail, subject || "(Sin asunto)", text.slice(0, 4000), provider]
      );

      // 2. Actualizar estado del lead a 'replied' (si no está ya derivado o en Brevo)
      await client.query(
        `UPDATE leads
         SET status = $1, replied_at = now(), updated_at = now()
         WHERE id = $2`,
        [nextStatus, lead.id]
      );

      // 3. PAUSAR inmediatamente cualquier secuencia activa para no mandar follow-ups automáticos
      await client.query(
        `UPDATE cadence_enrollments
         SET status = 'replied', updated_at = now()
         WHERE lead_id = $1 AND status = 'active'`,
        [lead.id]
      );
    });

    return NextResponse.json({
      ok: true,
      matched: true,
      leadId: lead.id,
      email: fromEmail,
      newStatus: nextStatus,
      cadencePaused: true,
    });
  } catch (err: any) {
    console.error("[Webhook Inbound Reply] Error:", err);
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 });
  }
}
