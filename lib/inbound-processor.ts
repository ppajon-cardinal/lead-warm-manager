import { query, withTransaction } from "@/lib/db";
import {
  classifyIncomingEmail,
  type InboundReplyType,
} from "@/lib/reply-classifier";

export interface ProcessInboundInput {
  fromEmail: string;
  subject: string;
  text: string;
  provider: string;
  headers?: Record<string, string | string[] | undefined>;
  imapUid?: number;
  ownAddresses?: string[];
}

export interface ProcessInboundResult {
  matched: boolean;
  classification: InboundReplyType;
  reason?: string;
  leadId?: string;
  targetEmail?: string;
  actionTaken:
    | "paused_as_replied"
    | "postponed_ooo"
    | "suppressed_bounced"
    | "duplicate_ignored"
    | "unmatched";
}

export async function processInboundMessage(
  input: ProcessInboundInput
): Promise<ProcessInboundResult> {
  const classification = classifyIncomingEmail({
    fromEmail: input.fromEmail,
    subject: input.subject,
    text: input.text,
    headers: input.headers,
    ownAddresses: input.ownAddresses,
  });

  const lookupEmail =
    classification.type === "bounce" && classification.bouncedRecipient
      ? classification.bouncedRecipient
      : input.fromEmail.toLowerCase().trim();

  if (!lookupEmail) {
    return {
      matched: false,
      classification: classification.type,
      reason: classification.reason,
      actionTaken: "unmatched",
    };
  }

  // Evitar procesar dos veces el mismo UID de IMAP
  if (input.imapUid) {
    const { rows: dupRows } = await query<{ id: string }>(
      "SELECT id FROM lead_replies WHERE imap_uid = $1 LIMIT 1",
      [input.imapUid]
    );
    if (dupRows[0]) {
      return {
        matched: true,
        classification: classification.type,
        actionTaken: "duplicate_ignored",
      };
    }
  }

  const { rows: leadRows } = await query<{
    id: string;
    email: string;
    status: string;
  }>("SELECT id, email, status FROM leads WHERE LOWER(email) = LOWER($1) LIMIT 1", [
    lookupEmail,
  ]);
  const lead = leadRows[0];

  if (!lead) {
    return {
      matched: false,
      classification: classification.type,
      reason: classification.reason,
      targetEmail: lookupEmail,
      actionTaken: "unmatched",
    };
  }

  const snippet = (input.text || "").slice(0, 4000);
  const safeSubject = input.subject || "(Sin asunto)";

  if (classification.type === "ooo") {
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO lead_replies (lead_id, from_email, subject, body_text, provider, reply_type, imap_uid, received_at)
         VALUES ($1, $2, $3, $4, $5, 'ooo', $6, now())`,
        [lead.id, input.fromEmail, safeSubject, snippet, input.provider, input.imapUid ?? null]
      );

      // Posponer próximo paso +4 días sin cancelar ni marcar como 'replied'
      await client.query(
        `UPDATE cadence_enrollments
         SET next_run_at = GREATEST(next_run_at, now() + interval '4 days'),
             updated_at = now()
         WHERE lead_id = $1 AND status = 'active'`,
        [lead.id]
      );
    });

    return {
      matched: true,
      classification: "ooo",
      reason: classification.reason,
      leadId: lead.id,
      targetEmail: lead.email,
      actionTaken: "postponed_ooo",
    };
  }

  if (classification.type === "bounce") {
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO lead_replies (lead_id, from_email, subject, body_text, provider, reply_type, imap_uid, received_at)
         VALUES ($1, $2, $3, $4, $5, 'bounce', $6, now())`,
        [lead.id, input.fromEmail, safeSubject, snippet, input.provider, input.imapUid ?? null]
      );

      await client.query(
        `INSERT INTO suppression_list (email, reason, source_note)
         VALUES ($1, 'bounced', $2)
         ON CONFLICT (email) DO UPDATE SET
           reason = EXCLUDED.reason,
           source_note = EXCLUDED.source_note`,
        [lead.email.toLowerCase().trim(), `Rebote NDR (${input.provider})`]
      );

      await client.query(
        `UPDATE leads
         SET status = 'bounced', validation_status = 'suppressed', updated_at = now()
         WHERE id = $1`,
        [lead.id]
      );

      await client.query(
        `UPDATE cadence_enrollments
         SET status = 'bounced', updated_at = now()
         WHERE lead_id = $1 AND status = 'active'`,
        [lead.id]
      );
    });

    return {
      matched: true,
      classification: "bounce",
      reason: classification.reason,
      leadId: lead.id,
      targetEmail: lead.email,
      actionTaken: "suppressed_bounced",
    };
  }

  // Respuesta humana real: marcar como replied y pausar secuencia activa
  const nextStatus = ["assigned_to_sales", "added_to_master"].includes(lead.status)
    ? lead.status
    : "replied";

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO lead_replies (lead_id, from_email, subject, body_text, provider, reply_type, imap_uid, received_at)
       VALUES ($1, $2, $3, $4, $5, 'human', $6, now())`,
      [lead.id, input.fromEmail, safeSubject, snippet, input.provider, input.imapUid ?? null]
    );

    await client.query(
      `UPDATE leads
       SET status = $1, replied_at = now(), updated_at = now()
       WHERE id = $2`,
      [nextStatus, lead.id]
    );

    await client.query(
      `UPDATE cadence_enrollments
       SET status = 'replied', updated_at = now()
       WHERE lead_id = $1 AND status = 'active'`,
      [lead.id]
    );
  });

  return {
    matched: true,
    classification: "human",
    leadId: lead.id,
    targetEmail: lead.email,
    actionTaken: "paused_as_replied",
  };
}
