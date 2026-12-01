import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).toLowerCase().trim();
}

/**
 * Webhook de detección automática de respuestas entrantes.
 * Compatible con Cloudflare Email Routing Worker (gratis) o Resend Inbound.
 *
 * Payload esperado (JSON):
 * {
 *   "from": "Name <prospect@agency.co.uk>",
 *   "subject": "Re: South America DMC Partnership",
 *   "text": "Hi Santiago, yes let's talk next Tuesday...",
 *   "provider": "cloudflare_email_worker"
 * }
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
    const nowIso = new Date().toISOString();

    // Buscar el lead por email
    const { data: lead, error: leadErr } = await supabaseAdmin
      .from("leads")
      .select("id, email, status")
      .eq("email", fromEmail)
      .maybeSingle();

    if (leadErr) {
      return NextResponse.json({ ok: false, error: leadErr.message }, { status: 500 });
    }

    if (!lead) {
      return NextResponse.json({
        ok: true,
        matched: false,
        message: `Remitente ${fromEmail} no figura en la base de leads.`,
      });
    }

    // 1. Registrar la respuesta en lead_replies
    await supabaseAdmin.from("lead_replies").insert([
      {
        lead_id: lead.id,
        from_email: fromEmail,
        subject: subject || "(Sin asunto)",
        body_text: text.slice(0, 4000),
        provider,
        received_at: nowIso,
      },
    ]);

    // 2. Actualizar estado del lead a 'replied' (si no está ya derivado o en Brevo)
    const nextStatus = ["assigned_to_sales", "added_to_master"].includes(lead.status)
      ? lead.status
      : "replied";

    await supabaseAdmin
      .from("leads")
      .update({
        status: nextStatus,
        replied_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", lead.id);

    // 3. PAUSAR inmediatamente cualquier secuencia activa para no mandar follow-ups automáticos
    await supabaseAdmin
      .from("cadence_enrollments")
      .update({
        status: "replied",
        updated_at: nowIso,
      })
      .eq("lead_id", lead.id)
      .eq("status", "active");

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
