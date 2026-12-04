"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { runOutreachBatch } from "@/lib/cadence-runner";
import { getImapConfig, syncHostingerInbox, type ImapSyncSummary } from "@/lib/imap-sync";
import { type LeadSource } from "@/types/database";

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
  reply_type?: "human" | "ooo" | "bounce";
  received_at: string;
  lead?: {
    first_name: string;
    last_name: string | null;
    status: string;
    company?: { name: string } | null;
  } | null;
}

export interface ImapStatusSummary {
  configured: boolean;
  accountEmail: string | null;
  lastCheckedAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  processedCount: number;
  oooCount: number;
  bouncedCount: number;
}

export interface WarmupSettingsSummary {
  id?: string;
  sender_email: string;
  reply_to_email: string;
  current_daily_limit: number;
  target_daily_limit: number;
  min_delay_seconds: number;
  max_delay_seconds: number;
  max_bounce_rate_pct: number;
  is_paused: boolean;
  active_days: number[];
  send_window_start: string;
  send_window_end: string;
  batch_size: number;
  min_interval_minutes: number;
  last_batch_run_at: string | null;
  send_plain_text: boolean;
  include_unsubscribe_footer: boolean;
  default_sales_email?: string | null;
}

export interface SourceWithStats extends LeadSource {
  totalLeads: number;
  inSequenceLeads: number;
}

export interface FailedOutreachItem {
  id: string;
  lead_email: string;
  subject: string | null;
  error_message: string | null;
  sent_at: string;
}

export interface AnalyticsDashboardData {
  deliverability: DeliverabilityMetrics;
  sourceRoi: SourceRoiRow[];
  sources: SourceWithStats[];
  recentReplies: LeadReplyItem[];
  recentFailures: FailedOutreachItem[];
  warmup: WarmupSettingsSummary;
  imap: ImapStatusSummary;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Number(((part / total) * 100).toFixed(1));
}

export async function getAnalyticsDashboard(): Promise<AnalyticsDashboardData> {
  const defaultWarmup: WarmupSettingsSummary = {
    sender_email: process.env.RESEND_FROM_EMAIL || "info@latincoming.com",
    reply_to_email: process.env.RESEND_REPLY_TO || "",
    current_daily_limit: Math.min(30, parseInt(process.env.MAX_DAILY_EMAILS || "30", 10)),
    target_daily_limit: 30,
    min_delay_seconds: parseInt(process.env.MIN_SECONDS_BETWEEN_EMAILS || "45", 10),
    max_delay_seconds: parseInt(process.env.MAX_SECONDS_BETWEEN_EMAILS || "120", 10),
    max_bounce_rate_pct: 3.0,
    is_paused: false,
    active_days: [1, 2, 3, 4, 5],
    send_window_start: "09:00",
    send_window_end: "18:00",
    batch_size: 5,
    min_interval_minutes: 55,
    last_batch_run_at: null,
    send_plain_text: true,
    include_unsubscribe_footer: false,
  };

  try {
    await requireAuth();
    const imapCfg = getImapConfig();
    const [logsRes, sourcesRes, leadsRes, repliesRes, failuresRes, warmupRes, imapRes] =
      await Promise.all([
        query<{
          status: string;
          delivered_at: string | null;
          opened_at: string | null;
          clicked_at: string | null;
          bounced_at: string | null;
        }>(
          "SELECT status, delivered_at, opened_at, clicked_at, bounced_at FROM outreach_logs WHERE channel = 'email'"
        ),
        query<LeadSource>("SELECT * FROM lead_sources ORDER BY annual_cost_usd DESC, name ASC"),
        query<{ status: string; source_id: string | null; validation_status: string }>(
          "SELECT status, source_id, validation_status FROM leads"
        ),
        query<LeadReplyItem>(
          `SELECT lr.id, lr.lead_id, lr.from_email, lr.subject, lr.body_text, lr.reply_type, lr.received_at,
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
        query<FailedOutreachItem>(
          `SELECT ol.id, COALESCE(l.email, 'desconocido') AS lead_email, ol.subject, ol.error_message, ol.sent_at
           FROM outreach_logs ol
           LEFT JOIN leads l ON l.id = ol.lead_id
           WHERE ol.channel = 'email' AND ol.status = 'failed'
           ORDER BY ol.sent_at DESC
           LIMIT 15`
        ),
        query("SELECT * FROM domain_warmup_settings LIMIT 1"),
        imapCfg
          ? query<{
              account_email: string;
              last_checked_at: string | null;
              last_status: string | null;
              last_error: string | null;
              processed_count: number;
              ooo_count: number;
              bounced_count: number;
            }>("SELECT * FROM imap_sync_state WHERE account_email = $1 LIMIT 1", [
              imapCfg.user.toLowerCase(),
            ])
          : Promise.resolve({ rows: [] as any[] }),
      ]);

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

    const rawSources = sourcesRes.rows;
    const leads = leadsRes.rows;

    const sourceRoi: SourceRoiRow[] = rawSources.map((src) => {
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

    const sources: SourceWithStats[] = rawSources.map((src) => {
      const srcLeads = leads.filter((l) => l.source_id === src.id);
      return {
        ...src,
        use_custom_schedule: Boolean(src.use_custom_schedule),
        active_days: Array.isArray(src.active_days) && src.active_days.length > 0
          ? src.active_days
          : [1, 2, 3, 4, 5],
        send_window_start: src.send_window_start || "09:00",
        send_window_end: src.send_window_end || "18:00",
        is_sending_paused: Boolean(src.is_sending_paused),
        totalLeads: srcLeads.length,
        inSequenceLeads: srcLeads.filter((l) => l.status === "in_sequence").length,
      };
    });

    const recentReplies = repliesRes.rows;
    const recentFailures = failuresRes.rows;

    const w = warmupRes.rows[0];
    const resolvedSender =
      w?.sender_email && w.sender_email !== "info@latincoming.com"
        ? w.sender_email
        : process.env.RESEND_FROM_EMAIL || w?.sender_email || defaultWarmup.sender_email;
    const resolvedReplyTo =
      w && w.reply_to_email !== null && w.reply_to_email !== undefined
        ? String(w.reply_to_email)
        : process.env.RESEND_REPLY_TO || "";

    const warmup: WarmupSettingsSummary = w
      ? {
          id: w.id,
          sender_email: resolvedSender,
          reply_to_email: resolvedReplyTo,
          current_daily_limit: w.current_daily_limit,
          target_daily_limit: w.target_daily_limit,
          min_delay_seconds: w.min_delay_seconds,
          max_delay_seconds: w.max_delay_seconds,
          max_bounce_rate_pct: Number(w.max_bounce_rate_pct ?? 3.0),
          is_paused: Boolean(w.is_paused),
          active_days: Array.isArray(w.active_days) && w.active_days.length > 0
            ? w.active_days
            : [1, 2, 3, 4, 5],
          send_window_start: w.send_window_start || "09:00",
          send_window_end: w.send_window_end || "18:00",
          batch_size: Number(w.batch_size ?? 5),
          min_interval_minutes: Number(w.min_interval_minutes ?? 55),
          last_batch_run_at: w.last_batch_run_at || null,
          send_plain_text: w.send_plain_text ?? true,
          include_unsubscribe_footer: Boolean(w.include_unsubscribe_footer ?? false),
          default_sales_email: w.default_sales_email || null,
        }
      : defaultWarmup;

    const imapRow = imapRes.rows[0];
    const imap: ImapStatusSummary = {
      configured: Boolean(imapCfg),
      accountEmail: imapCfg?.user || null,
      lastCheckedAt: imapRow?.last_checked_at || null,
      lastStatus: imapRow?.last_status || null,
      lastError: imapRow?.last_error || null,
      processedCount: Number(imapRow?.processed_count || 0),
      oooCount: Number(imapRow?.ooo_count || 0),
      bouncedCount: Number(imapRow?.bounced_count || 0),
    };

    return {
      deliverability,
      sourceRoi,
      sources,
      recentReplies,
      recentFailures,
      warmup,
      imap,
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
      sources: [],
      recentReplies: [],
      recentFailures: [],
      warmup: defaultWarmup,
      imap: {
        configured: false,
        accountEmail: null,
        lastCheckedAt: null,
        lastStatus: null,
        lastError: null,
        processedCount: 0,
        oooCount: 0,
        bouncedCount: 0,
      },
    };
  }
}

export async function updateWarmupControls(params: {
  senderEmail?: string;
  replyToEmail?: string;
  dailyLimit?: number;
  isPaused?: boolean;
  activeDays?: number[];
  sendWindowStart?: string;
  sendWindowEnd?: string;
  batchSize?: number;
  minIntervalMinutes?: number;
  minDelaySeconds?: number;
  maxDelaySeconds?: number;
  maxBounceRatePct?: number;
  sendPlainText?: boolean;
  includeUnsubscribeFooter?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const defaultSender = process.env.RESEND_FROM_EMAIL || "info@latincoming.com";
    const safeSender = params.senderEmail?.trim() || undefined;
    if (safeSender && !safeSender.includes("@")) {
      return {
        success: false,
        error: "El remitente (From) debe incluir una dirección de correo válida.",
      };
    }

    const hasReplyToUpdate = params.replyToEmail !== undefined;
    const cleanedReplyTo = hasReplyToUpdate ? params.replyToEmail!.trim() : "";
    if (hasReplyToUpdate && cleanedReplyTo && !cleanedReplyTo.includes("@")) {
      return {
        success: false,
        error: "El correo de respuesta (Reply-To) no es válido.",
      };
    }

    const { rows: existingRows } = await query<{ id: string }>(
      "SELECT id FROM domain_warmup_settings LIMIT 1"
    );
    const existing = existingRows[0];

    const safeLimit =
      params.dailyLimit !== undefined
        ? Math.min(30, Math.max(1, Math.round(params.dailyLimit)))
        : undefined;
    const safeBatchSize =
      params.batchSize !== undefined
        ? Math.min(15, Math.max(1, Math.round(params.batchSize)))
        : undefined;
    const safeInterval =
      params.minIntervalMinutes !== undefined
        ? Math.min(480, Math.max(5, Math.round(params.minIntervalMinutes)))
        : undefined;
    const safeMinDelay =
      params.minDelaySeconds !== undefined
        ? Math.min(300, Math.max(10, Math.round(params.minDelaySeconds)))
        : undefined;
    const safeMaxDelay =
      params.maxDelaySeconds !== undefined
        ? Math.min(600, Math.max(safeMinDelay ?? 15, Math.round(params.maxDelaySeconds)))
        : undefined;
    const safeBounce =
      params.maxBounceRatePct !== undefined
        ? Math.min(10, Math.max(0.5, Number(params.maxBounceRatePct)))
        : undefined;
    const safeDays =
      params.activeDays !== undefined
        ? params.activeDays.filter((d) => d >= 1 && d <= 7)
        : undefined;

    if (existing?.id) {
      await query(
        `UPDATE domain_warmup_settings
         SET sender_email = COALESCE($1, sender_email),
             current_daily_limit = COALESCE($2, current_daily_limit),
             is_paused = COALESCE($3, is_paused),
             active_days = COALESCE($4::int[], active_days),
             send_window_start = COALESCE($5, send_window_start),
             send_window_end = COALESCE($6, send_window_end),
             batch_size = COALESCE($7, batch_size),
             min_interval_minutes = COALESCE($8, min_interval_minutes),
             min_delay_seconds = COALESCE($9, min_delay_seconds),
             max_delay_seconds = COALESCE($10, max_delay_seconds),
             max_bounce_rate_pct = COALESCE($11, max_bounce_rate_pct),
             send_plain_text = COALESCE($12, send_plain_text),
             include_unsubscribe_footer = COALESCE($13, include_unsubscribe_footer),
             reply_to_email = CASE WHEN $14::boolean THEN $15 ELSE reply_to_email END,
             updated_at = now()
         WHERE id = $16`,
        [
          safeSender ?? null,
          safeLimit ?? null,
          params.isPaused ?? null,
          safeDays ?? null,
          params.sendWindowStart ?? null,
          params.sendWindowEnd ?? null,
          safeBatchSize ?? null,
          safeInterval ?? null,
          safeMinDelay ?? null,
          safeMaxDelay ?? null,
          safeBounce ?? null,
          params.sendPlainText ?? null,
          params.includeUnsubscribeFooter ?? null,
          hasReplyToUpdate,
          cleanedReplyTo,
          existing.id,
        ]
      );
    } else {
      await query(
        `INSERT INTO domain_warmup_settings (
           sender_email, reply_to_email, current_daily_limit, target_daily_limit, is_paused,
           active_days, send_window_start, send_window_end, batch_size,
           min_interval_minutes, min_delay_seconds, max_delay_seconds, max_bounce_rate_pct,
           send_plain_text, include_unsubscribe_footer
         )
         VALUES ($1, $2, $3, 30, $4, $5::int[], $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          safeSender || defaultSender,
          hasReplyToUpdate ? cleanedReplyTo : process.env.RESEND_REPLY_TO || null,
          safeLimit ?? 15,
          params.isPaused ?? false,
          safeDays && safeDays.length > 0 ? safeDays : [1, 2, 3, 4, 5],
          params.sendWindowStart || "09:00",
          params.sendWindowEnd || "18:00",
          safeBatchSize ?? 5,
          safeInterval ?? 55,
          safeMinDelay ?? 45,
          safeMaxDelay ?? 120,
          safeBounce ?? 3.0,
          params.sendPlainText ?? true,
          params.includeUnsubscribeFooter ?? false,
        ]
      );
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar warmup." };
  }
}

export async function triggerOutreachBatchAction(options: {
  dryRun?: boolean;
  force?: boolean;
  skipDelay?: boolean;
}): Promise<{ success: boolean; summary?: any; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    if (!options.dryRun) {
      await syncHostingerInbox();
    }
    const summary = await runOutreachBatch({
      dryRun: Boolean(options.dryRun),
      skipDelay: Boolean(options.dryRun) || Boolean(options.skipDelay),
      force: Boolean(options.force),
    });
    return { success: true, summary };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al ejecutar tanda." };
  }
}

export async function syncImapNowAction(): Promise<ImapSyncSummary> {
  await requireAuth(["admin", "operator"]);
  return syncHostingerInbox();
}
