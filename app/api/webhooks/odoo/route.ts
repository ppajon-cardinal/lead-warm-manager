import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { type CommercialStage } from "@/types/database";

export const dynamic = "force-dynamic";

const VALID_STAGES: CommercialStage[] = [
  "delivered",
  "contacted",
  "quoted",
  "won",
  "lost",
  "disqualified",
];

function verifySecret(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Webhook opcional para recibir cambios de etapa desde Odoo Automated Actions.
 * Header requerido: `x-odoo-secret: <ODOO_WEBHOOK_SECRET>` (o Bearer token).
 */
export async function POST(req: NextRequest) {
  const configuredSecret = process.env.ODOO_WEBHOOK_SECRET;
  if (!configuredSecret) {
    return NextResponse.json(
      { error: "ODOO_WEBHOOK_SECRET no configurado en el servidor." },
      { status: 503 }
    );
  }

  const headerSecret =
    req.headers.get("x-odoo-secret") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    null;

  if (!verifySecret(headerSecret, configuredSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const marketingLeadId = body?.marketing_lead_id ? String(body.marketing_lead_id).trim() : null;
    const odooRef = body?.odoo_reference ? String(body.odoo_reference).trim() : null;
    const contactEmail = body?.contact_email
      ? String(body.contact_email).trim().toLowerCase()
      : null;

    const stage = String(body?.commercial_stage || "") as CommercialStage;
    if (!VALID_STAGES.includes(stage)) {
      return NextResponse.json({ error: "commercial_stage inválido" }, { status: 400 });
    }

    const quotedUsd =
      body?.quoted_amount_usd !== undefined && body?.quoted_amount_usd !== null
        ? Number(body.quoted_amount_usd)
        : null;
    const wonUsd =
      body?.won_amount_usd !== undefined && body?.won_amount_usd !== null
        ? Number(body.won_amount_usd)
        : null;
    const lostReason = body?.lost_reason ? String(body.lost_reason).trim() : null;
    const note = body?.sales_feedback_note ? String(body.sales_feedback_note).trim() : null;

    if (!marketingLeadId && !odooRef && !contactEmail) {
      return NextResponse.json(
        { error: "Enviá marketing_lead_id, odoo_reference o contact_email para vincular." },
        { status: 400 }
      );
    }

    const whereClause = marketingLeadId
      ? "id = $1"
      : odooRef
        ? "odoo_reference = $1"
        : "LOWER(contact_email) = $1";
    const lookupValue = marketingLeadId || odooRef || contactEmail;

    const { rows } = await query(
      `UPDATE marketing_leads
       SET commercial_stage = $2,
           quoted_amount_usd = COALESCE($3, quoted_amount_usd),
           won_amount_usd = CASE WHEN $2 = 'won' THEN COALESCE($4, won_amount_usd) ELSE won_amount_usd END,
           won_at = CASE WHEN $2 = 'won' THEN COALESCE(won_at, now()) ELSE NULL END,
           odoo_reference = COALESCE($5, odoo_reference),
           lost_reason = COALESCE($6, lost_reason),
           sales_feedback_note = COALESCE($7, sales_feedback_note),
           stage_updated_at = now(),
           stage_updated_by = 'odoo:webhook'
       WHERE id = (
         SELECT id FROM marketing_leads
         WHERE ${whereClause}
         ORDER BY delivered_at DESC
         LIMIT 1
       )
       RETURNING id, contact_email, commercial_stage, won_amount_usd, odoo_reference`,
      [lookupValue, stage, quotedUsd, wonUsd, odooRef, lostReason, note]
    );

    if (!rows[0]) {
      return NextResponse.json(
        { ok: false, error: "No se encontró un Lead derivado coincidente." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, updated: rows[0] });
  } catch (err: any) {
    console.error("[Odoo Webhook] Error:", err);
    return NextResponse.json({ error: "Error procesando webhook" }, { status: 500 });
  }
}
