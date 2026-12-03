"use server";

import crypto from "crypto";
import { query, withTransaction } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { sendEmailSafe, DEFAULT_FROM_EMAIL } from "@/lib/resend";
import { htmlToCleanPlainText } from "@/lib/template-engine";
import { buildHandoffFeedbackUrl } from "@/lib/handoff-token";
import { isImapConfigured } from "@/lib/imap-sync";

export interface ReplyThreadSummary {
  lead_id: string;
  email: string;
  first_name: string;
  last_name: string | null;
  status: string;
  preferred_language: string;
  phone: string | null;
  instagram_handle: string | null;
  linkedin_url: string | null;
  notes: string | null;
  company_name: string | null;
  company_country: string | null;
  source_name: string | null;
  latest_reply_id: string | null;
  latest_subject: string | null;
  latest_body: string | null;
  latest_reply_type: "human" | "ooo" | "bounce" | null;
  latest_received_at: string | null;
  reply_count: number;
  outbound_count: number;
  forwarded_to: string | null;
  forwarded_at: string | null;
  forwarded_by: string | null;
}

export interface ThreadMessage {
  id: string;
  direction: "outbound" | "inbound";
  timestamp: string;
  from: string;
  subject: string | null;
  body: string;
  status_or_type: string;
  forwarded_to?: string | null;
  forwarded_at?: string | null;
  forwarded_by?: string | null;
  handoff_note?: string | null;
}

export interface LeadConversationDetail {
  lead: {
    id: string;
    email: string;
    first_name: string;
    last_name: string | null;
    status: string;
    preferred_language: string;
    phone: string | null;
    instagram_handle: string | null;
    linkedin_url: string | null;
    notes: string | null;
    source_id: string | null;
    import_batch_id: string | null;
    company_name: string | null;
    company_country: string | null;
    company_website: string | null;
    source_name: string | null;
  };
  messages: ThreadMessage[];
}

export async function getReplyInboxOverview(): Promise<{
  threads: ReplyThreadSummary[];
  defaultSalesEmail: string;
  imapConfigured: boolean;
}> {
  try {
    await requireAuth();

    const [threadsRes, warmupRes] = await Promise.all([
      query<ReplyThreadSummary>(`
        SELECT
          l.id AS lead_id,
          l.email,
          l.first_name,
          l.last_name,
          l.status,
          l.preferred_language,
          l.phone,
          l.instagram_handle,
          l.linkedin_url,
          l.notes,
          c.name AS company_name,
          c.country AS company_country,
          ls.name AS source_name,
          lr.id AS latest_reply_id,
          lr.subject AS latest_subject,
          lr.body_text AS latest_body,
          lr.reply_type AS latest_reply_type,
          lr.received_at AS latest_received_at,
          (SELECT COUNT(*)::int FROM lead_replies r2 WHERE r2.lead_id = l.id) AS reply_count,
          (SELECT COUNT(*)::int FROM outreach_logs ol WHERE ol.lead_id = l.id AND ol.status != 'failed') AS outbound_count,
          fwd.forwarded_to,
          fwd.forwarded_at,
          fwd.forwarded_by
        FROM leads l
        LEFT JOIN companies c ON c.id = l.company_id
        LEFT JOIN lead_sources ls ON ls.id = l.source_id
        LEFT JOIN LATERAL (
          SELECT id, subject, body_text, reply_type, received_at
          FROM lead_replies
          WHERE lead_id = l.id
          ORDER BY received_at DESC
          LIMIT 1
        ) lr ON true
        LEFT JOIN LATERAL (
          SELECT forwarded_to, forwarded_at, forwarded_by
          FROM lead_replies
          WHERE lead_id = l.id AND forwarded_at IS NOT NULL
          ORDER BY forwarded_at DESC
          LIMIT 1
        ) fwd ON true
        WHERE lr.id IS NOT NULL OR l.status IN ('replied', 'assigned_to_sales')
        ORDER BY COALESCE(lr.received_at, l.replied_at, l.updated_at) DESC
      `),
      query<{ default_sales_email: string | null }>(
        "SELECT default_sales_email FROM domain_warmup_settings LIMIT 1"
      ),
    ]);

    return {
      threads: threadsRes.rows,
      defaultSalesEmail: warmupRes.rows[0]?.default_sales_email || "",
      imapConfigured: isImapConfigured(),
    };
  } catch (err) {
    console.error("[Replies] Error en getReplyInboxOverview:", err);
    return {
      threads: [],
      defaultSalesEmail: "",
      imapConfigured: isImapConfigured(),
    };
  }
}

export async function getLeadConversation(
  leadId: string
): Promise<LeadConversationDetail | null> {
  try {
    await requireAuth();

    const [leadRes, outboundRes, inboundRes] = await Promise.all([
      query<LeadConversationDetail["lead"]>(
        `SELECT
           l.id, l.email, l.first_name, l.last_name, l.status, l.preferred_language,
           l.phone, l.instagram_handle, l.linkedin_url, l.notes,
           l.source_id, l.import_batch_id,
           c.name AS company_name, c.country AS company_country, c.website AS company_website,
           ls.name AS source_name
         FROM leads l
         LEFT JOIN companies c ON c.id = l.company_id
         LEFT JOIN lead_sources ls ON ls.id = l.source_id
         WHERE l.id = $1
         LIMIT 1`,
        [leadId]
      ),
      query<{
        id: string;
        subject: string | null;
        message_body: string;
        status: string;
        sent_at: string;
        channel: string;
      }>(
        `SELECT id, subject, message_body, status, sent_at, channel
         FROM outreach_logs
         WHERE lead_id = $1 AND status != 'failed'
         ORDER BY sent_at ASC`,
        [leadId]
      ),
      query<{
        id: string;
        from_email: string;
        subject: string | null;
        body_text: string | null;
        reply_type: string | null;
        received_at: string;
        forwarded_to: string | null;
        forwarded_at: string | null;
        forwarded_by: string | null;
        handoff_note: string | null;
      }>(
        `SELECT id, from_email, subject, body_text, reply_type, received_at,
                forwarded_to, forwarded_at, forwarded_by, handoff_note
         FROM lead_replies
         WHERE lead_id = $1
         ORDER BY received_at ASC`,
        [leadId]
      ),
    ]);

    const lead = leadRes.rows[0];
    if (!lead) return null;

    const outboundMsgs: ThreadMessage[] = outboundRes.rows.map((m) => ({
      id: `out-${m.id}`,
      direction: "outbound",
      timestamp: m.sent_at,
      from: "Nuestro equipo",
      subject: m.subject,
      body: htmlToCleanPlainText(m.message_body || ""),
      status_or_type: m.status,
    }));

    const inboundMsgs: ThreadMessage[] = inboundRes.rows.map((m) => ({
      id: `in-${m.id}`,
      direction: "inbound",
      timestamp: m.received_at,
      from: m.from_email,
      subject: m.subject,
      body: (m.body_text || "").trim(),
      status_or_type: m.reply_type || "human",
      forwarded_to: m.forwarded_to,
      forwarded_at: m.forwarded_at,
      forwarded_by: m.forwarded_by,
      handoff_note: m.handoff_note,
    }));

    const messages = [...outboundMsgs, ...inboundMsgs].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    return { lead, messages };
  } catch (err) {
    console.error("[Replies] Error en getLeadConversation:", err);
    return null;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function forwardLeadConversationToSales(input: {
  leadId: string;
  toEmail: string;
  note?: string;
  markAsAssigned?: boolean;
  includeSalesFeedbackLinks?: boolean;
}): Promise<{ success: boolean; error?: string; marketingLeadId?: string }> {
  try {
    const actor = await requireAuth(["admin", "operator"]);
    const toEmail = input.toEmail?.trim().toLowerCase();
    if (!toEmail || !toEmail.includes("@")) {
      return { success: false, error: "Ingresá un email destino válido para derivar." };
    }

    const detail = await getLeadConversation(input.leadId);
    if (!detail) {
      return { success: false, error: "No se encontró el contacto." };
    }

    const [warmupRes, existingMlRes] = await Promise.all([
      query<{ id: string; sender_email: string | null }>(
        "SELECT id, sender_email FROM domain_warmup_settings LIMIT 1"
      ),
      query<{ id: string }>(
        "SELECT id FROM marketing_leads WHERE lead_id = $1 LIMIT 1",
        [detail.lead.id]
      ),
    ]);
    const warmupRow = warmupRes.rows[0];
    const targetMarketingLeadId = existingMlRes.rows[0]?.id || crypto.randomUUID();

    const envFrom = process.env.RESEND_FROM_EMAIL;
    const effectiveFrom =
      warmupRow?.sender_email && warmupRow.sender_email !== "info@latincoming.com"
        ? warmupRow.sender_email
        : envFrom || warmupRow?.sender_email || DEFAULT_FROM_EMAIL;

    const { lead, messages } = detail;
    const leadFullName =
      [lead.first_name, lead.last_name].filter(Boolean).join(" ").trim() || lead.email;

    const latestInbound = [...messages].reverse().find((m) => m.direction === "inbound");
    const baseSubject = latestInbound?.subject || "Conversación con prospecto B2B";
    const subject = `[Lead Calificado] ${leadFullName}${
      lead.company_name ? ` (${lead.company_name})` : ""
    } — ${baseSubject}`;

    const formatArgDate = (iso: string) =>
      new Date(iso).toLocaleString("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
      });

    const lines: string[] = [];
    lines.push("DERIVACIÓN DE LEAD DESDE MARKETING");
    lines.push("========================================");
    if (input.note?.trim()) {
      lines.push("");
      lines.push(`Nota de ${actor.full_name} (${actor.email}):`);
      lines.push(input.note.trim());
    }
    lines.push("");
    lines.push("DATOS DEL CONTACTO");
    lines.push(`- Nombre: ${leadFullName}`);
    lines.push(`- Email (al responder este correo le escribís directo): ${lead.email}`);
    if (lead.company_name) lines.push(`- Agencia / Empresa: ${lead.company_name}`);
    if (lead.company_country) lines.push(`- País: ${lead.company_country}`);
    if (lead.company_website) lines.push(`- Web: ${lead.company_website}`);
    if (lead.phone) lines.push(`- Teléfono: ${lead.phone}`);
    if (lead.instagram_handle) lines.push(`- Instagram: @${lead.instagram_handle}`);
    if (lead.linkedin_url) lines.push(`- LinkedIn: ${lead.linkedin_url}`);
    lines.push(`- Idioma preferido: ${(lead.preferred_language || "en").toUpperCase()}`);
    if (lead.source_name) lines.push(`- Base / Origen: ${lead.source_name}`);
    if (lead.notes) lines.push(`- Notas previas: ${lead.notes}`);

    lines.push("");
    lines.push("HISTORIAL COMPLETO DE COMUNICACIÓN");
    lines.push("========================================");

    if (messages.length === 0) {
      lines.push("(Sin mensajes previos registrados en la base)");
    } else {
      for (const msg of messages) {
        const tag =
          msg.direction === "inbound"
            ? `RESPUESTA DEL CONTACTO (${msg.from})`
            : "ENVIADO POR NOSOTROS";
        lines.push("");
        lines.push(`[${formatArgDate(msg.timestamp)} ART] ${tag}`);
        if (msg.subject) lines.push(`Asunto: ${msg.subject}`);
        lines.push("----------------------------------------");
        lines.push(msg.body || "(Sin contenido)");
      }
    }

    const markAssigned = input.markAsAssigned !== false;
    const includeFeedbackLinks =
      markAssigned && input.includeSalesFeedbackLinks !== false;

    let htmlBody: string | undefined;
    if (includeFeedbackLinks) {
      const quotedUrl = buildHandoffFeedbackUrl(targetMarketingLeadId, "quoted");
      const wonUrl = buildHandoffFeedbackUrl(targetMarketingLeadId, "won");
      const lostUrl = buildHandoffFeedbackUrl(targetMarketingLeadId, "lost");

      lines.push("");
      lines.push("ACTUALIZACIÓN RÁPIDA PARA MARKETING (1 CLIC, SIN LOGIN):");
      lines.push(`- En cotización / Odoo: ${quotedUrl}`);
      lines.push(`- Venta cerrada (USD): ${wonUrl}`);
      lines.push(`- Perdido / No califica: ${lostUrl}`);

      const escapedThread = escapeHtml(lines.slice(0, -5).join("\n"));
      htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 680px; color: #0f172a; line-height: 1.55;">
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px 16px; margin-bottom: 18px;">
            <p style="margin: 0 0 8px; font-size: 13px; font-weight: 700; color: #1e293b;">
              Actualización rápida para Marketing (1 clic, sin usuario ni clave):
            </p>
            <p style="margin: 0 0 12px; font-size: 12px; color: #475569;">
              Cuando cargues o avances este lead en <strong>Odoo</strong>, avisale a Marketing con un clic:
            </p>
            <div>
              <a href="${escapeHtml(quotedUrl)}" style="display:inline-block; background:#2563eb; color:#ffffff; text-decoration:none; font-size:12px; font-weight:600; padding:8px 12px; border-radius:6px; margin-right:6px; margin-bottom:6px;">
                Cotizando / En Odoo
              </a>
              <a href="${escapeHtml(wonUrl)}" style="display:inline-block; background:#059669; color:#ffffff; text-decoration:none; font-size:12px; font-weight:600; padding:8px 12px; border-radius:6px; margin-right:6px; margin-bottom:6px;">
                Venta Cerrada (USD)
              </a>
              <a href="${escapeHtml(lostUrl)}" style="display:inline-block; background:#64748b; color:#ffffff; text-decoration:none; font-size:12px; font-weight:600; padding:8px 12px; border-radius:6px; margin-bottom:6px;">
                Perdido / No califica
              </a>
            </div>
          </div>
          <pre style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; white-space: pre-wrap; font-size: 13px; color: #1e293b; margin: 0;">${escapedThread}</pre>
        </div>
      `;
    }

    await sendEmailSafe({
      to: toEmail,
      from: effectiveFrom,
      replyTo: lead.email,
      subject,
      text: lines.join("\n"),
      html: htmlBody,
    });

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE lead_replies
         SET forwarded_to = $1,
             forwarded_at = now(),
             forwarded_by = $2,
             handoff_note = $3
         WHERE lead_id = $4`,
        [toEmail, actor.email, input.note?.trim() || null, lead.id]
      );

      if (markAssigned) {
        await client.query(
          `INSERT INTO marketing_leads (
             id, lead_id, source_id, import_batch_id,
             contact_name, contact_email, company_name, country,
             channel, delivered_to_email, delivered_by, delivered_at, handoff_note
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'email_reply', $9, $10, now(), $11)
           ON CONFLICT (lead_id) WHERE lead_id IS NOT NULL DO UPDATE SET
             source_id = COALESCE(EXCLUDED.source_id, marketing_leads.source_id),
             import_batch_id = COALESCE(EXCLUDED.import_batch_id, marketing_leads.import_batch_id),
             contact_name = EXCLUDED.contact_name,
             contact_email = EXCLUDED.contact_email,
             company_name = COALESCE(EXCLUDED.company_name, marketing_leads.company_name),
             country = COALESCE(EXCLUDED.country, marketing_leads.country),
             delivered_to_email = EXCLUDED.delivered_to_email,
             delivered_by = EXCLUDED.delivered_by,
             delivered_at = now(),
             handoff_note = COALESCE(EXCLUDED.handoff_note, marketing_leads.handoff_note)`,
          [
            targetMarketingLeadId,
            lead.id,
            lead.source_id,
            lead.import_batch_id,
            leadFullName,
            lead.email,
            lead.company_name,
            lead.company_country,
            toEmail,
            actor.email,
            input.note?.trim() || null,
          ]
        );

        if (lead.status !== "added_to_master") {
          await client.query(
            `UPDATE leads
             SET status = 'assigned_to_sales', updated_at = now()
             WHERE id = $1`,
            [lead.id]
          );
        }
      }

      await client.query(
        `UPDATE cadence_enrollments
         SET status = CASE WHEN status = 'active' THEN 'replied' ELSE status END,
             updated_at = now()
         WHERE lead_id = $1 AND status = 'active'`,
        [lead.id]
      );

      if (warmupRow?.id) {
        await client.query(
          `UPDATE domain_warmup_settings
           SET default_sales_email = $1, updated_at = now()
           WHERE id = $2`,
          [toEmail, warmupRow.id]
        );
      }
    });

    return {
      success: true,
      marketingLeadId: markAssigned ? targetMarketingLeadId : undefined,
    };
  } catch (err: any) {
    console.error("[Replies] Error al reenviar a comercial:", err);
    return {
      success: false,
      error: err?.message || "No se pudo reenviar la conversación.",
    };
  }
}
