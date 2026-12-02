"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export interface DeliverabilityMetrics {
  totalSent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  failed: number;
  deliveryRatePct: number;
  openRatePct: number;
  clickRatePct: number;
  bounceRatePct: number;
}

export interface SourceRoiRow {
  sourceId: string;
  sourceName: string;
  annualCostUsd: number;
  totalLeads: number;
  mxValidLeads: number;
  inSequence: number;
  replied: number;
  assignedToSales: number;
  addedToMaster: number;
  bounced: number;
  replyRatePct: number;
  costPerValidLead: number | null;
  costPerReply: number | null;
  costPerMaster: number | null;
}

export interface LeadReplyItem {
  id: string;
  lead_id: string;
  from_email: string;
  subject: string | null;
  body_text: string | null;
  received_at: string;
  lead?: {
    first_name: string;
    last_name: string | null;
    status: string;
    company?: { name: string } | null;
  } | null;
}

export interface WarmupSettingsSummary {
  id?: string;
  sender_email: string;
  current_daily_limit: number;
  target_daily_limit: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  max_bounce_rate_pct: number;
  is_paused: boolean;
}

export interface AnalyticsDashboardData {
  deliverability: DeliverabilityMetrics;
  sourceRoi: SourceRoiRow[];
  recentReplies: LeadReplyItem[];
  warmup: WarmupSettingsSummary;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

export async function getAnalyticsDashboard(): Promise<AnalyticsDashboardData> {
  const defaultWarmup: WarmupSettingsSummary = {
    sender_email: process.env.RESEND_FROM_EMAIL || "info@latincoming.com",
    current_daily_limit: Math.min(30, parseInt(process.env.MAX_DAILY_EMAILS || "30", 10)),
    target_daily_limit: 30,
    min_delay_seconds: parseInt(process.env.MIN_SECONDS_BETWEEN_EMAILS || "45", 10),
    max_delay_seconds: parseInt(process.env.MAX_SECONDS_BETWEEN_EMAILS || "120", 10),
    max_bounce_rate_pct: 3.0,
    is_paused: false,
  };

  try {
    await requireAuth();
    const [logsRes, sourcesRes, leadsRes, repliesRes, warmupRes] = await Promise.all([
      query<{
        status: string;
        delivered_at: string | null;
        opened_at: string | null;
        clicked_at: string | null;
        bounced_at: string | null;
      }>(
        "SELECT status, delivered_at, opened_at, clicked_at, bounced_at FROM outreach_logs WHERE channel = 'email'"
      ),
      query("SELECT * FROM lead_sources ORDER BY annual_cost_usd DESC"),
      query<{ status: string; source_id: string | null; validation_status: string }>(
        "SELECT status, source_id, validation_status FROM leads"
      ),
      query<LeadReplyItem>(
        `SELECT lr.id, lr.lead_id, lr.from_email, lr.subject, lr.body_text, lr.received_at,
                CASE WHEN l.id IS NOT NULL THEN jsonb_build_object(
                  'first_name', l.first_name,
                  'last_name', l.last_name,
                  'status', l.status,
                  'company', CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('name', c.name) ELSE NULL END
                ) ELSE NULL END AS lead
         FROM lead_replies lr
         LEFT JOIN leads l ON l.id = lr.lead_id
         LEFT JOIN companies c ON c.id = l.company_id
         ORDER BY lr.received_at DESC
         LIMIT 20`
      ),
      query("SELECT * FROM domain_warmup_settings LIMIT 1"),
    ]);

    // 1. Entregabilidad
    const logs = logsRes.rows;
    const totalSent = logs.filter((l) => l.status !== "failed").length;
    const failed = logs.filter((l) => l.status === "failed").length;
    const bounced = logs.filter((l) => l.status === "bounced" || Boolean(l.bounced_at)).length;
    const opened = logs.filter(
      (l) => l.status === "opened" || l.status === "clicked" || Boolean(l.opened_at)
    ).length;
    const clicked = logs.filter((l) => l.status === "clicked" || Boolean(l.clicked_at)).length;
    const delivered = logs.filter(
      (l) => ["delivered", "opened", "clicked"].includes(l.status) || Boolean(l.delivered_at)
    ).length;

    const deliverability: DeliverabilityMetrics = {
      totalSent,
      delivered,
      opened,
      clicked,
      bounced,
      failed,
      deliveryRatePct: pct(delivered, totalSent),
      openRatePct: pct(opened, delivered || totalSent),
      clickRatePct: pct(clicked, delivered || totalSent),
      bounceRatePct: pct(bounced, totalSent),
    };

    // 2. ROI por fuente
    const sources = sourcesRes.rows;
    const leads = leadsRes.rows;

    const sourceRoi: SourceRoiRow[] = sources.map((src) => {
      const srcLeads = leads.filter((l) => l.source_id === src.id);
      const totalLeads = srcLeads.length;
      const mxValidLeads = srcLeads.filter((l) => l.validation_status === "valid_mx").length;
      const inSequence = srcLeads.filter((l) => l.status === "in_sequence").length;
      const replied = srcLeads.filter((l) =>
        ["replied", "assigned_to_sales", "added_to_master"].includes(l.status)
      ).length;
      const assignedToSales = srcLeads.filter((l) => l.status === "assigned_to_sales").length;
      const addedToMaster = srcLeads.filter((l) => l.status === "added_to_master").length;
      const srcBounced = srcLeads.filter((l) => l.status === "bounced").length;
      const cost = Number(src.annual_cost_usd) || 0;

      const contactedOrWarm = inSequence + replied + srcBounced;

      return {
        sourceId: src.id,
        sourceName: src.name,
        annualCostUsd: cost,
        totalLeads,
        mxValidLeads,
        inSequence,
        replied,
        assignedToSales,
        addedToMaster,
        bounced: srcBounced,
        replyRatePct: pct(replied, contactedOrWarm || totalLeads),
        costPerValidLead:
          cost > 0 && (mxValidLeads || totalLeads) > 0
            ? Number((cost / (mxValidLeads || totalLeads)).toFixed(2))
            : null,
        costPerReply: cost > 0 && replied > 0 ? Number((cost / replied).toFixed(2)) : null,
        costPerMaster: cost > 0 && addedToMaster > 0 ? Number((cost / addedToMaster).toFixed(2)) : null,
      };
    });

    // 3. Respuestas recientes
    const recentReplies = repliesRes.rows;

    // 4. Warmup settings
    const w = warmupRes.rows[0];
    const warmup: WarmupSettingsSummary = w
      ? {
          id: w.id,
          sender_email: w.sender_email,
          current_daily_limit: w.current_daily_limit,
          target_daily_limit: w.target_daily_limit,
          min_delay_seconds: w.min_delay_seconds,
          max_delay_seconds: w.max_delay_seconds,
          max_bounce_rate_pct: Number(w.max_bounce_rate_pct ?? 3.0),
          is_paused: Boolean(w.is_paused),
        }
      : defaultWarmup;

    return {
      deliverability,
      sourceRoi,
      recentReplies,
      warmup,
    };
  } catch (err) {
    console.error("[Analytics] Error:", err);
    return {
      deliverability: {
        totalSent: 0,
        delivered: 0,
        opened: 0,
        clicked: 0,
        bounced: 0,
        failed: 0,
        deliveryRatePct: 0,
        openRatePct: 0,
        clickRatePct: 0,
        bounceRatePct: 0,
      },
      sourceRoi: [],
      recentReplies: [],
      warmup: defaultWarmup,
    };
  }
}

export async function updateWarmupControls(params: {
  dailyLimit?: number;
  isPaused?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const senderEmail = process.env.RESEND_FROM_EMAIL || "info@latincoming.com";
    const { rows: existingRows } = await query<{ id: string }>(
      "SELECT id FROM domain_warmup_settings LIMIT 1"
    );
    const existing = existingRows[0];

    const safeLimit =
      params.dailyLimit !== undefined
        ? Math.min(30, Math.max(1, Math.round(params.dailyLimit)))
        : undefined;

    if (existing?.id) {
      await query(
        `UPDATE domain_warmup_settings
         SET current_daily_limit = COALESCE($1, current_daily_limit),
             is_paused = COALESCE($2, is_paused),
             updated_at = now()
         WHERE id = $3`,
        [safeLimit ?? null, params.isPaused ?? null, existing.id]
      );
    } else {
      await query(
        `INSERT INTO domain_warmup_settings
           (sender_email, current_daily_limit, target_daily_limit, is_paused)
         VALUES ($1, $2, 30, $3)`,
        [senderEmail, safeLimit ?? 15, params.isPaused ?? false]
      );
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar warmup." };
  }
}
