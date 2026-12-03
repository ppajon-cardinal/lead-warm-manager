import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { verifyHandoffToken } from "@/lib/handoff-token";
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

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.json({ error: "Token requerido." }, { status: 400 });
  }

  const verified = verifyHandoffToken(token);
  if (!verified) {
    return NextResponse.json(
      { error: "El enlace no es válido o fue alterado." },
      { status: 403 }
    );
  }

  const { rows } = await query<{
    id: string;
    contact_name: string;
    contact_email: string | null;
    company_name: string | null;
    country: string | null;
    source_name: string | null;
    delivered_at: string;
    delivered_to_email: string | null;
    handoff_note: string | null;
    commercial_stage: CommercialStage;
    quoted_amount_usd: number | null;
    won_amount_usd: number | null;
    odoo_reference: string | null;
    lost_reason: string | null;
    sales_feedback_note: string | null;
    stage_updated_at: string;
  }>(
    `SELECT ml.id, ml.contact_name, ml.contact_email, ml.company_name, ml.country,
            ls.name AS source_name, ml.delivered_at, ml.delivered_to_email, ml.handoff_note,
            ml.commercial_stage, ml.quoted_amount_usd, ml.won_amount_usd,
            ml.odoo_reference, ml.lost_reason, ml.sales_feedback_note, ml.stage_updated_at
     FROM marketing_leads ml
     LEFT JOIN lead_sources ls ON ls.id = ml.source_id
     WHERE ml.id = $1
     LIMIT 1`,
    [verified.marketingLeadId]
  );

  if (!rows[0]) {
    return NextResponse.json({ error: "Lead no encontrado." }, { status: 404 });
  }

  return NextResponse.json({ lead: rows[0] });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const token = String(body?.token || "");
    const verified = verifyHandoffToken(token);
    if (!verified) {
      return NextResponse.json(
        { error: "Enlace inválido o expirado." },
        { status: 403 }
      );
    }

    const stage = String(body?.commercial_stage || "") as CommercialStage;
    if (!VALID_STAGES.includes(stage)) {
      return NextResponse.json({ error: "Etapa comercial inválida." }, { status: 400 });
    }

    const quotedUsd =
      body?.quoted_amount_usd !== undefined &&
      body?.quoted_amount_usd !== null &&
      body?.quoted_amount_usd !== ""
        ? Number(body.quoted_amount_usd)
        : null;
    const wonUsd =
      body?.won_amount_usd !== undefined &&
      body?.won_amount_usd !== null &&
      body?.won_amount_usd !== ""
        ? Number(body.won_amount_usd)
        : null;

    if (quotedUsd !== null && (!Number.isFinite(quotedUsd) || quotedUsd < 0)) {
      return NextResponse.json({ error: "Monto cotizado inválido." }, { status: 400 });
    }
    if (wonUsd !== null && (!Number.isFinite(wonUsd) || wonUsd < 0)) {
      return NextResponse.json({ error: "Monto de venta inválido." }, { status: 400 });
    }
    if (stage === "won" && (!wonUsd || wonUsd <= 0)) {
      return NextResponse.json(
        { error: "Para registrar Venta Cerrada indicá el monto en USD (> 0)." },
        { status: 400 }
      );
    }

    const odooRef = body?.odoo_reference ? String(body.odoo_reference).trim() : null;
    const lostReason = body?.lost_reason ? String(body.lost_reason).trim() : null;
    const feedbackNote = body?.sales_feedback_note
      ? String(body.sales_feedback_note).trim()
      : null;

    const { rows } = await query(
      `UPDATE marketing_leads
       SET commercial_stage = $1::text,
           quoted_amount_usd = COALESCE($2::numeric, quoted_amount_usd),
           won_amount_usd = CASE WHEN $1::text = 'won' THEN $3::numeric ELSE NULL::numeric END,
           won_at = CASE WHEN $1::text = 'won' THEN COALESCE(won_at, now()) ELSE NULL::timestamptz END,
           odoo_reference = COALESCE($4::text, odoo_reference),
           lost_reason = CASE WHEN $1::text IN ('lost', 'disqualified') THEN $5::text ELSE NULL::text END,
           sales_feedback_note = COALESCE($6::text, sales_feedback_note),
           stage_updated_at = now(),
           stage_updated_by = 'comercial:enlace'
       WHERE id = $7::uuid
       RETURNING id, commercial_stage, quoted_amount_usd, won_amount_usd, odoo_reference, stage_updated_at`,
      [stage, quotedUsd, wonUsd, odooRef, lostReason, feedbackNote, verified.marketingLeadId]
    );

    if (!rows[0]) {
      return NextResponse.json({ error: "Lead no encontrado." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, lead: rows[0] });
  } catch (err: any) {
    console.error("[Handoff API] Error:", err);
    return NextResponse.json(
      { error: "Error al guardar la actualización." },
      { status: 500 }
    );
  }
}
