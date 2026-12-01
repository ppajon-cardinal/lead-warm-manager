"use server";

import { supabaseAdmin } from "@/lib/supabase";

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
    const [logsRes, sourcesRes, leadsRes, repliesRes, warmupRes] = await Promise.all([
      supabaseAdmin
        .from("outreach_logs")
        .select("status, delivered_at, opened_at, clicked_at, bounced_at")
        .eq("channel", "email"),
      supabaseAdmin.from("lead_sources").select("*").order("annual_cost_usd", { ascending: false }),
      supabaseAdmin.from("leads").select("status, source_id, validation_status"),
      supabaseAdmin
        .from("lead_replies")
        .select("id, lead_id, from_email, subject, body_text, received_at, lead:leads(first_name, last_name, status, company:companies(name))")
        .order("received_at", { ascending: false })
        .limit(20),
      supabaseAdmin.from("domain_warmup_settings").select("*").limit(1).maybeSingle(),
    ]);

    // 1. Entregabilidad
    const logs = (logsRes.data as any[]) || [];
    const totalSent = logs.filter((l) => l.status !== "failed").length;
    const failed = logs.filter((l) => l.status === "failed").length;
    const bounced = logs.filter((l) => l.status === "bounced" || Boolean(l.bounced_at)).length;
    const opened = logs.filter(
      (l) => l.status === "opened" || l.status === "clicked" || Boolean(l.opened_at)
    ).length;
    const clicked = logs.filter((l) => l.status === "clicked" || Boolean(l.clicked_at)).length;
    const delivered = logs.filter(
      (l) =>
        ["delivered", "opened", "clicked"].includes(l.status) || Boolean(l.delivered_at)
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
    const sources = (sourcesRes.data as any[]) || [];
    const leads = (leadsRes.data as any[]) || [];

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
        costPerValidLead: cost > 0 && (mxValidLeads || totalLeads) > 0
          ? Number((cost / (mxValidLeads || totalLeads)).toFixed(2))
          : null,
        costPerReply: cost > 0 && replied > 0 ? Number((cost / replied).toFixed(2)) : null,
        costPerMaster: cost > 0 && addedToMaster > 0 ? Number((cost / addedToMaster).toFixed(2)) : null,
      };
    });

    // 3. Respuestas recientes
    const recentReplies: LeadReplyItem[] = repliesRes.error
      ? []
      : ((repliesRes.data as unknown as LeadReplyItem[]) || []);

    // 4. Warmup settings
    const w = warmupRes.data as any;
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
    const senderEmail = process.env.RESEND_FROM_EMAIL || "info@latincoming.com";
    const { data: existing } = await supabaseAdmin
      .from("domain_warmup_settings")
      .select("id")
      .limit(1)
      .maybeSingle();

    const safeLimit =
      params.dailyLimit !== undefined
        ? Math.min(30, Math.max(1, Math.round(params.dailyLimit)))
        : undefined;

    if (existing?.id) {
      const updatePayload: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (safeLimit !== undefined) updatePayload.current_daily_limit = safeLimit;
      if (params.isPaused !== undefined) updatePayload.is_paused = params.isPaused;

      const { error } = await supabaseAdmin
        .from("domain_warmup_settings")
        .update(updatePayload)
        .eq("id", existing.id);

      if (error) return { success: false, error: error.message };
    } else {
      const { error } = await supabaseAdmin.from("domain_warmup_settings").insert([
        {
          sender_email: senderEmail,
          current_daily_limit: safeLimit ?? 15,
          target_daily_limit: 30,
          is_paused: params.isPaused ?? false,
        },
      ]);
      if (error) return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar warmup." };
  }
}
