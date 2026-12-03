"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { buildHandoffFeedbackUrl } from "@/lib/handoff-token";
import {
  type CommercialStage,
  type InvestmentCategory,
  type MarketingInvestment,
  type MarketingLead,
  type MarketingLeadChannel,
} from "@/types/database";

export interface MarketingRoiFilters {
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string;   // YYYY-MM-DD
  sourceId?: string;
}

export interface FunnelOverview {
  totalContacts: number;
  contactedContacts: number;
  humanReplies: number;
  deliveredLeads: number;
  contactedBySalesLeads: number;
  quotedLeads: number;
  wonLeads: number;
  lostLeads: number;
  disqualifiedLeads: number;
  totalInvestmentUsd: number;
  totalQuotedUsd: number;
  totalWonUsd: number;
  cplUsd: number | null;
  cacUsd: number | null;
  roiPct: number | null;
  qualificationRatePct: number;
  winRatePct: number;
  quoteToWinPct: number;
  avgDaysToClose: number | null;
}

export interface SourceMarketingRoiRow {
  sourceId: string;
  sourceName: string;
  investmentUsd: number;
  contactsCount: number;
  repliesCount: number;
  deliveredLeads: number;
  quotedLeads: number;
  wonLeads: number;
  disqualifiedLeads: number;
  wonUsd: number;
  cplUsd: number | null;
  roiPct: number | null;
}

export interface SalesRepBreakdownRow {
  salesEmail: string;
  deliveredLeads: number;
  inProgressLeads: number;
  quotedLeads: number;
  wonLeads: number;
  lostLeads: number;
  disqualifiedLeads: number;
  quotedUsd: number;
  wonUsd: number;
  winRatePct: number;
  disqualificationRatePct: number;
  avgDaysToClose: number | null;
}

export interface MarketingLeadWithUrl extends MarketingLead {
  feedback_url: string;
}

export interface MarketingRoiOverviewData {
  funnel: FunnelOverview;
  sourceBreakdown: SourceMarketingRoiRow[];
  salesRepBreakdown: SalesRepBreakdownRow[];
  marketingLeads: MarketingLeadWithUrl[];
  investments: MarketingInvestment[];
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

function inDateRange(isoOrDate: string | null | undefined, from?: string, to?: string): boolean {
  if (!isoOrDate) return false;
  const day = isoOrDate.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export async function getMarketingRoiOverview(
  filters: MarketingRoiFilters = {}
): Promise<MarketingRoiOverviewData> {
  await requireAuth();

  const dateFrom = filters.dateFrom?.trim() || undefined;
  const dateTo = filters.dateTo?.trim() || undefined;
  const sourceId = filters.sourceId?.trim() || undefined;

  const [sourcesRes, contactsRes, outreachRes, repliesRes, mlRes, invRes] = await Promise.all([
    query<{ id: string; name: string }>("SELECT id, name FROM lead_sources ORDER BY name ASC"),
    query<{ id: string; source_id: string | null; status: string; created_at: string }>(
      "SELECT id, source_id, status, created_at FROM leads"
    ),
    query<{ lead_id: string; sent_at: string }>(
      "SELECT DISTINCT ON (lead_id) lead_id, sent_at FROM outreach_logs WHERE status != 'failed' ORDER BY lead_id, sent_at ASC"
    ),
    query<{ lead_id: string; reply_type: string | null; received_at: string }>(
      "SELECT lead_id, reply_type, received_at FROM lead_replies"
    ),
    query<MarketingLead>(
      `SELECT ml.*, ls.name AS source_name
       FROM marketing_leads ml
       LEFT JOIN lead_sources ls ON ls.id = ml.source_id
       ORDER BY ml.delivered_at DESC`
    ),
    query<MarketingInvestment>(
      `SELECT mi.*, ls.name AS source_name
       FROM marketing_investments mi
       LEFT JOIN lead_sources ls ON ls.id = mi.source_id
       ORDER BY mi.incurred_date DESC, mi.created_at DESC`
    ),
  ]);

  const contactsById = new Map(contactsRes.rows.map((c) => [c.id, c]));

  const filteredContacts = contactsRes.rows.filter((c) => {
    if (sourceId && c.source_id !== sourceId) return false;
    if ((dateFrom || dateTo) && !inDateRange(c.created_at, dateFrom, dateTo)) return false;
    return true;
  });

  const filteredOutreachLeadIds = new Set(
    outreachRes.rows
      .filter((o) => {
        const contact = contactsById.get(o.lead_id);
        if (sourceId && contact?.source_id !== sourceId) return false;
        if ((dateFrom || dateTo) && !inDateRange(o.sent_at, dateFrom, dateTo)) return false;
        return true;
      })
      .map((o) => o.lead_id)
  );

  const humanReplyLeadIds = new Set(
    repliesRes.rows
      .filter((r) => {
        if (r.reply_type && r.reply_type !== "human") return false;
        const contact = contactsById.get(r.lead_id);
        if (sourceId && contact?.source_id !== sourceId) return false;
        if ((dateFrom || dateTo) && !inDateRange(r.received_at, dateFrom, dateTo)) return false;
        return true;
      })
      .map((r) => r.lead_id)
  );

  const filteredMl = mlRes.rows.filter((ml) => {
    if (sourceId && ml.source_id !== sourceId) return false;
    if ((dateFrom || dateTo) && !inDateRange(ml.delivered_at, dateFrom, dateTo)) return false;
    return true;
  });

  const filteredInvestments = invRes.rows.filter((inv) => {
    if (sourceId && inv.source_id !== sourceId) return false;
    if ((dateFrom || dateTo) && !inDateRange(inv.incurred_date, dateFrom, dateTo)) return false;
    return true;
  });

  const deliveredLeads = filteredMl.length;
  const contactedBySalesLeads = filteredMl.filter((m) => m.commercial_stage === "contacted").length;
  const quotedLeads = filteredMl.filter((m) =>
    ["quoted", "won"].includes(m.commercial_stage)
  ).length;
  const wonRows = filteredMl.filter((m) => m.commercial_stage === "won");
  const wonLeads = wonRows.length;
  const lostLeads = filteredMl.filter((m) => m.commercial_stage === "lost").length;
  const disqualifiedLeads = filteredMl.filter((m) => m.commercial_stage === "disqualified").length;

  const totalInvestmentUsd = Number(
    filteredInvestments.reduce((sum, i) => sum + (Number(i.amount_usd) || 0), 0).toFixed(2)
  );
  const totalQuotedUsd = Number(
    filteredMl
      .filter((m) => ["quoted", "won"].includes(m.commercial_stage))
      .reduce((sum, m) => sum + (Number(m.quoted_amount_usd) || 0), 0)
      .toFixed(2)
  );
  const totalWonUsd = Number(
    wonRows.reduce((sum, m) => sum + (Number(m.won_amount_usd) || 0), 0).toFixed(2)
  );

  const closeDurations = wonRows
    .filter((m) => m.won_at && m.delivered_at)
    .map((m) => {
      const diffMs =
        new Date(m.won_at as string).getTime() - new Date(m.delivered_at).getTime();
      return Math.max(0, diffMs / (1000 * 60 * 60 * 24));
    });
  const avgDaysToClose =
    closeDurations.length > 0
      ? Number(
          (closeDurations.reduce((a, b) => a + b, 0) / closeDurations.length).toFixed(1)
        )
      : null;

  const cplUsd =
    totalInvestmentUsd > 0 && deliveredLeads > 0
      ? Number((totalInvestmentUsd / deliveredLeads).toFixed(2))
      : null;
  const cacUsd =
    totalInvestmentUsd > 0 && wonLeads > 0
      ? Number((totalInvestmentUsd / wonLeads).toFixed(2))
      : null;
  const roiPct =
    totalInvestmentUsd > 0
      ? Number((((totalWonUsd - totalInvestmentUsd) / totalInvestmentUsd) * 100).toFixed(1))
      : null;

  const funnel: FunnelOverview = {
    totalContacts: filteredContacts.length,
    contactedContacts: filteredOutreachLeadIds.size,
    humanReplies: humanReplyLeadIds.size,
    deliveredLeads,
    contactedBySalesLeads,
    quotedLeads,
    wonLeads,
    lostLeads,
    disqualifiedLeads,
    totalInvestmentUsd,
    totalQuotedUsd,
    totalWonUsd,
    cplUsd,
    cacUsd,
    roiPct,
    qualificationRatePct: pct(deliveredLeads - disqualifiedLeads, deliveredLeads),
    winRatePct: pct(wonLeads, deliveredLeads),
    quoteToWinPct: pct(wonLeads, quotedLeads),
    avgDaysToClose,
  };

  // Desglose por Fuente
  const sourceBreakdown: SourceMarketingRoiRow[] = sourcesRes.rows
    .filter((s) => !sourceId || s.id === sourceId)
    .map((src) => {
      const sInv = filteredInvestments
        .filter((i) => i.source_id === src.id)
        .reduce((sum, i) => sum + (Number(i.amount_usd) || 0), 0);
      const sContacts = filteredContacts.filter((c) => c.source_id === src.id).length;
      const sReplies = [...humanReplyLeadIds].filter(
        (lid) => contactsById.get(lid)?.source_id === src.id
      ).length;
      const sMl = filteredMl.filter((m) => m.source_id === src.id);
      const sDelivered = sMl.length;
      const sQuoted = sMl.filter((m) => ["quoted", "won"].includes(m.commercial_stage)).length;
      const sWonRows = sMl.filter((m) => m.commercial_stage === "won");
      const sWon = sWonRows.length;
      const sDisq = sMl.filter((m) => m.commercial_stage === "disqualified").length;
      const sWonUsd = Number(
        sWonRows.reduce((sum, m) => sum + (Number(m.won_amount_usd) || 0), 0).toFixed(2)
      );
      const invFixed = Number(sInv.toFixed(2));

      return {
        sourceId: src.id,
        sourceName: src.name,
        investmentUsd: invFixed,
        contactsCount: sContacts,
        repliesCount: sReplies,
        deliveredLeads: sDelivered,
        quotedLeads: sQuoted,
        wonLeads: sWon,
        disqualifiedLeads: sDisq,
        wonUsd: sWonUsd,
        cplUsd: invFixed > 0 && sDelivered > 0 ? Number((invFixed / sDelivered).toFixed(2)) : null,
        roiPct:
          invFixed > 0 ? Number((((sWonUsd - invFixed) / invFixed) * 100).toFixed(1)) : null,
      };
    })
    .filter(
      (r) =>
        r.investmentUsd > 0 || r.contactsCount > 0 || r.deliveredLeads > 0 || r.wonUsd > 0
    );

  // Desglose por Ejecutivo Comercial (seguimiento calidad vs eficiencia ventas)
  const repMap = new Map<string, MarketingLead[]>();
  for (const ml of filteredMl) {
    const key = ml.delivered_to_email?.trim().toLowerCase() || "Sin asignar";
    const arr = repMap.get(key) || [];
    arr.push(ml);
    repMap.set(key, arr);
  }

  const salesRepBreakdown: SalesRepBreakdownRow[] = Array.from(repMap.entries())
    .map(([salesEmail, items]) => {
      const wonItems = items.filter((i) => i.commercial_stage === "won");
      const quotedItems = items.filter((i) => ["quoted", "won"].includes(i.commercial_stage));
      const inProgress = items.filter((i) =>
        ["delivered", "contacted"].includes(i.commercial_stage)
      ).length;
      const lost = items.filter((i) => i.commercial_stage === "lost").length;
      const disq = items.filter((i) => i.commercial_stage === "disqualified").length;
      const durations = wonItems
        .filter((i) => i.won_at && i.delivered_at)
        .map((i) =>
          Math.max(
            0,
            (new Date(i.won_at as string).getTime() - new Date(i.delivered_at).getTime()) /
              (1000 * 60 * 60 * 24)
          )
        );

      return {
        salesEmail,
        deliveredLeads: items.length,
        inProgressLeads: inProgress,
        quotedLeads: quotedItems.length,
        wonLeads: wonItems.length,
        lostLeads: lost,
        disqualifiedLeads: disq,
        quotedUsd: Number(
          quotedItems.reduce((s, i) => s + (Number(i.quoted_amount_usd) || 0), 0).toFixed(2)
        ),
        wonUsd: Number(
          wonItems.reduce((s, i) => s + (Number(i.won_amount_usd) || 0), 0).toFixed(2)
        ),
        winRatePct: pct(wonItems.length, items.length),
        disqualificationRatePct: pct(disq, items.length),
        avgDaysToClose:
          durations.length > 0
            ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1))
            : null,
      };
    })
    .sort((a, b) => b.wonUsd - a.wonUsd || b.deliveredLeads - a.deliveredLeads);

  const marketingLeads: MarketingLeadWithUrl[] = filteredMl.map((ml) => ({
    ...ml,
    feedback_url: buildHandoffFeedbackUrl(ml.id),
  }));

  return {
    funnel,
    sourceBreakdown,
    salesRepBreakdown,
    marketingLeads,
    investments: filteredInvestments,
  };
}

export async function createManualMarketingLead(input: {
  contact_name: string;
  contact_email?: string;
  company_name?: string;
  country?: string;
  source_id?: string | null;
  channel: MarketingLeadChannel;
  delivered_to_email: string;
  delivered_at?: string;
  handoff_note?: string;
  odoo_reference?: string;
}): Promise<{ success: boolean; error?: string; id?: string }> {
  try {
    const actor = await requireAuth(["admin", "operator"]);
    if (!input.contact_name.trim()) {
      return { success: false, error: "Ingresá el nombre del contacto o agencia." };
    }
    if (!input.delivered_to_email.trim()) {
      return { success: false, error: "Indicá a qué vendedor o área comercial se derivó." };
    }

    const { rows } = await query<{ id: string }>(
      `INSERT INTO marketing_leads (
         source_id, contact_name, contact_email, company_name, country,
         channel, delivered_to_email, delivered_by, delivered_at, handoff_note, odoo_reference
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::timestamptz, now()), $10, $11)
       RETURNING id`,
      [
        input.source_id || null,
        input.contact_name.trim(),
        input.contact_email?.trim().toLowerCase() || null,
        input.company_name?.trim() || null,
        input.country?.trim() || null,
        input.channel || "manual",
        input.delivered_to_email.trim().toLowerCase(),
        actor.email,
        input.delivered_at ? new Date(input.delivered_at).toISOString() : null,
        input.handoff_note?.trim() || null,
        input.odoo_reference?.trim() || null,
      ]
    );

    return { success: true, id: rows[0]?.id };
  } catch (err: any) {
    return { success: false, error: err?.message || "No se pudo registrar el lead." };
  }
}

export async function updateMarketingLeadStage(input: {
  id: string;
  commercial_stage: CommercialStage;
  delivered_to_email?: string;
  quoted_amount_usd?: number | null;
  won_amount_usd?: number | null;
  odoo_reference?: string | null;
  lost_reason?: string | null;
  sales_feedback_note?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAuth(["admin", "operator"]);

    const isWon = input.commercial_stage === "won";
    if (isWon && (!input.won_amount_usd || input.won_amount_usd <= 0)) {
      return {
        success: false,
        error: "Para marcar Venta Cerrada ingresá el monto en USD (> 0).",
      };
    }

    await query(
      `UPDATE marketing_leads
       SET commercial_stage = $1,
           delivered_to_email = COALESCE(NULLIF($2, ''), delivered_to_email),
           quoted_amount_usd = $3,
           won_amount_usd = $4,
           won_at = CASE
             WHEN $1 = 'won' THEN COALESCE(won_at, now())
             ELSE NULL
           END,
           odoo_reference = $5,
           lost_reason = $6,
           sales_feedback_note = $7,
           stage_updated_at = now(),
           stage_updated_by = $8
       WHERE id = $9`,
      [
        input.commercial_stage,
        input.delivered_to_email?.trim().toLowerCase() || "",
        input.quoted_amount_usd ?? null,
        isWon ? input.won_amount_usd ?? null : null,
        input.odoo_reference?.trim() || null,
        ["lost", "disqualified"].includes(input.commercial_stage)
          ? input.lost_reason?.trim() || null
          : null,
        input.sales_feedback_note?.trim() || null,
        actor.email,
        input.id,
      ]
    );

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "No se pudo actualizar el lead." };
  }
}

export async function deleteMarketingLead(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query("DELETE FROM marketing_leads WHERE id = $1", [id]);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "No se pudo eliminar el registro." };
  }
}

export async function createMarketingInvestment(input: {
  incurred_date: string;
  source_id?: string | null;
  category: InvestmentCategory;
  concept: string;
  amount_usd: number;
  notes?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAuth(["admin", "operator"]);
    if (!input.concept.trim()) {
      return { success: false, error: "Ingresá un concepto para la inversión." };
    }
    if (!Number.isFinite(input.amount_usd) || input.amount_usd < 0) {
      return { success: false, error: "Ingresá un monto válido en USD." };
    }

    await query(
      `INSERT INTO marketing_investments (
         incurred_date, source_id, category, concept, amount_usd, notes, created_by
       ) VALUES ($1::date, $2, $3, $4, $5, $6, $7)`,
      [
        input.incurred_date || new Date().toISOString().slice(0, 10),
        input.source_id || null,
        input.category || "herramienta",
        input.concept.trim(),
        Number(input.amount_usd.toFixed(2)),
        input.notes?.trim() || null,
        actor.email,
      ]
    );

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "No se pudo registrar la inversión." };
  }
}

export async function deleteMarketingInvestment(
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query("DELETE FROM marketing_investments WHERE id = $1", [id]);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "No se pudo eliminar la inversión." };
  }
}
