"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Upload,
  MessageSquare,
  Send,
  CheckSquare,
  LineChart,
  Check,
  ArrowRight,
  AlertTriangle,
  X,
} from "lucide-react";
import { type AuthUser } from "@/lib/session";
import { type DashboardStats, type Lead } from "@/types/database";
import {
  getReplyInboxOverview,
  forwardLeadConversationToSales,
  type ReplyThreadSummary,
} from "@/app/actions/replies";
import {
  getAnalyticsDashboard,
  updateWarmupControls,
  type AnalyticsDashboardData,
} from "@/app/actions/analytics";
import {
  getTodayManualSteps,
  completeManualCadenceStep,
  type ManualStepTodayItem,
  type TodayManualStepsOverview,
} from "@/app/actions/manual-steps";
import {
  ARGENTINA_TIMEZONE,
  getArgentinaNowParts,
  isWithinArgentinaSchedule,
} from "@/lib/schedule";
import { type NavTab } from "@/app/components/Navbar";
import {
  Badge,
  Button,
  Card,
  GlassPanel,
  ProgressBar,
} from "@/app/components/ui";

interface TodayViewProps {
  currentUser: AuthUser;
  stats: DashboardStats | null;
  leads: Lead[];
  onNavigate: (tab: NavTab) => void;
  onOpenConversation: (leadId: string) => void;
  onStatsChanged: () => void;
  initialThreads?: ReplyThreadSummary[];
  initialDefaultSalesEmail?: string;
  initialAnalytics?: AnalyticsDashboardData | null;
  initialManualSteps?: TodayManualStepsOverview | null;
}

function formatInt(value: number): string {
  return Math.round(value).toLocaleString("es-AR");
}

function formatDecimal(value: number, fractionDigits = 1): string {
  return value.toLocaleString("es-AR", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

function formatThresholdPct(value: number): string {
  const isWhole = Number.isInteger(value);
  return value.toLocaleString("es-AR", {
    minimumFractionDigits: isWhole ? 0 : 1,
    maximumFractionDigits: 1,
  });
}

function formatLongHeaderDate(date: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  const clean = formatted.replace(",", "");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function getGreetingByHour(hour: number): string {
  if (hour >= 5 && hour < 13) return "Buen día";
  if (hour >= 13 && hour < 20) return "Buenas tardes";
  return "Buenas noches";
}

function getFirstName(fullName: string): string {
  const trimmed = (fullName || "").trim();
  if (!trimmed) return "equipo";
  return trimmed.split(/\s+/)[0];
}

function getInitials(firstName: string, lastName: string | null, email: string): string {
  const full = [firstName, lastName].filter(Boolean).join(" ").trim();
  if (!full) return (email || "??").slice(0, 2).toUpperCase();
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRelativeTime(iso: string | null, capitalized = true): string {
  if (!iso) return "Sin fecha";
  const targetMs = new Date(iso).getTime();
  if (Number.isNaN(targetMs)) return "Sin fecha";

  const diffMins = Math.max(1, Math.round((Date.now() - targetMs) / 60000));
  if (diffMins < 60) {
    const prefix = capitalized ? "Hace" : "hace";
    return `${prefix} ${formatInt(diffMins)} min`;
  }

  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) {
    const prefix = capitalized ? "Hace" : "hace";
    return `${prefix} ${formatInt(diffHours)} h`;
  }

  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) {
    return capitalized ? "Hace 1 día" : "hace 1 día";
  }
  if (diffDays < 7) {
    const prefix = capitalized ? "Hace" : "hace";
    return `${prefix} ${formatInt(diffDays)} días`;
  }

  const shortDate = new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(new Date(iso))
    .replace(/[.,]/g, "");
  return capitalized
    ? shortDate.charAt(0).toUpperCase() + shortDate.slice(1)
    : shortDate;
}

function extractReplySnippet(body: string | null, subject: string | null): string {
  const raw = (body || "").trim();
  if (raw) {
    const firstLines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith(">"));
    const joined = firstLines.join(" ").replace(/\s+/g, " ").trim();
    if (joined) {
      return joined.length > 180 ? `${joined.slice(0, 177).trimEnd()}…` : joined;
    }
  }
  if (subject && subject.trim()) {
    return `Asunto: ${subject.trim()}`;
  }
  return "Mensaje sin vista previa de texto.";
}

function formatArgentinaHHMM(date: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function TodayView({
  currentUser,
  stats,
  leads,
  onNavigate,
  onOpenConversation,
  onStatsChanged,
  initialThreads,
  initialDefaultSalesEmail,
  initialAnalytics,
  initialManualSteps,
}: TodayViewProps) {
  const hasInitialData =
    initialThreads !== undefined ||
    initialAnalytics !== undefined ||
    initialManualSteps !== undefined;
  const [threads, setThreads] = useState<ReplyThreadSummary[]>(
    initialThreads ?? []
  );
  const [defaultSalesEmail, setDefaultSalesEmail] = useState(
    initialDefaultSalesEmail ?? ""
  );
  const [analytics, setAnalytics] = useState<AnalyticsDashboardData | null>(
    initialAnalytics ?? null
  );
  const [manualOverview, setManualOverview] =
    useState<TodayManualStepsOverview | null>(initialManualSteps ?? null);
  const [isLoadingToday, setIsLoadingToday] = useState(!hasInitialData);

  // Estado para completar pasos manuales
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());
  const [manualStepError, setManualStepError] = useState<string | null>(null);

  // Estado para derivación a comercial con aviso previo
  const [forwardingThread, setForwardingThread] = useState<ReplyThreadSummary | null>(
    null
  );
  const [salesEmailInput, setSalesEmailInput] = useState("");
  const [handoffNote, setHandoffNote] = useState("");
  const [isSubmittingForward, setIsSubmittingForward] = useState(false);
  const [forwardFeedback, setForwardFeedback] = useState<{
    tone: "success" | "danger";
    text: string;
  } | null>(null);

  // Estado para pausar/reanudar envíos automáticos
  const [isTogglingPause, setIsTogglingPause] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);

  const canMutate = currentUser.role === "admin" || currentUser.role === "operator";

  const loadTodayDetails = useCallback(async () => {
    setIsLoadingToday(true);
    try {
      const [inboxRes, analyticsRes, manualRes] = await Promise.all([
        getReplyInboxOverview(),
        getAnalyticsDashboard(),
        getTodayManualSteps(),
      ]);
      setThreads(inboxRes.threads);
      setDefaultSalesEmail(inboxRes.defaultSalesEmail || "");
      setAnalytics(analyticsRes);
      setManualOverview(manualRes);
    } catch (err) {
      console.error("[TodayView] Error al cargar datos de Hoy:", err);
    } finally {
      setIsLoadingToday(false);
    }
  }, []);

  useEffect(() => {
    if (hasInitialData) return;
    loadTodayDetails();
  }, [hasInitialData, loadTodayDetails]);

  const nowParts = useMemo(() => getArgentinaNowParts(), []);
  const headerDateLabel = useMemo(() => formatLongHeaderDate(), []);
  const greetingText = `${getGreetingByHour(nowParts.hour)}, ${getFirstName(
    currentUser.full_name
  )}`;

  const leadMap = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const lead of leads) {
      map.set(lead.id, lead);
    }
    return map;
  }, [leads]);

  // Respuestas pendientes de atender: excluye derivadas y rebotes DSN, ordena primero "Respuesta" (human) y luego "Fuera de oficina" (ooo), por fecha descendente
  const pendingReplies = useMemo(() => {
    const unattended = threads.filter(
      (t) =>
        t.status !== "assigned_to_sales" &&
        !t.forwarded_at &&
        t.latest_reply_type !== "bounce"
    );

    return [...unattended].sort((a, b) => {
      const aPriority = a.latest_reply_type === "ooo" ? 1 : 0;
      const bPriority = b.latest_reply_type === "ooo" ? 1 : 0;
      if (aPriority !== bPriority) return aPriority - bPriority;

      const aTime = a.latest_received_at ? new Date(a.latest_received_at).getTime() : 0;
      const bTime = b.latest_received_at ? new Date(b.latest_received_at).getTime() : 0;
      return bTime - aTime;
    });
  }, [threads]);

  const oldestPendingReceivedAt = useMemo(() => {
    const withDate = pendingReplies
      .map((t) => t.latest_received_at)
      .filter((d): d is string => Boolean(d));
    if (withDate.length === 0) return null;
    return withDate.reduce((oldest, current) =>
      new Date(current).getTime() < new Date(oldest).getTime() ? current : oldest
    );
  }, [pendingReplies]);

  const unansweredMetricCount = stats?.replied ?? pendingReplies.length;
  const sentToday = stats?.quota.emailsSentToday ?? 0;
  const dailyLimit = stats?.quota.dailyLimit ?? 30;
  const remainingToday =
    stats?.quota.remainingToday ?? Math.max(0, dailyLimit - sentToday);
  const canSendQuota = stats?.quota.canSend ?? sentToday < dailyLimit;

  const pendingManualSteps = manualOverview?.pendingSteps ?? [];
  const completedManualTodayCount = manualOverview?.completedTodayCount ?? 0;
  const totalManualTodayCount =
    pendingManualSteps.length + completedManualTodayCount;

  const warmup = analytics?.warmup;
  const isWarmupPaused = Boolean(warmup?.is_paused);

  const scheduleCheck = useMemo(() => {
    if (!warmup) {
      return { allowed: true, argTimeStr: nowParts.timeStr };
    }
    return isWithinArgentinaSchedule({
      active_days: warmup.active_days,
      send_window_start: warmup.send_window_start,
      send_window_end: warmup.send_window_end,
    });
  }, [warmup, nowParts.timeStr]);

  const nextSendLabel = useMemo(() => {
    if (!warmup) return "—";
    if (isWarmupPaused) return "En pausa";
    if (!canSendQuota) return "Cupo completo";
    if (!scheduleCheck.allowed) return warmup.send_window_start;
    if (warmup.last_batch_run_at) {
      const nextMs =
        new Date(warmup.last_batch_run_at).getTime() +
        Math.max(1, warmup.min_interval_minutes) * 60 * 1000;
      if (nextMs > Date.now()) {
        return formatArgentinaHHMM(new Date(nextMs));
      }
    }
    return "Próxima tanda";
  }, [warmup, isWarmupPaused, canSendQuota, scheduleCheck.allowed]);

  const bounceRatePct =
    manualOverview?.bounce7d.bounceRatePct ??
    analytics?.deliverability.bounceRatePct ??
    0;
  const maxBouncePct = warmup?.max_bounce_rate_pct ?? 5;
  const isBounceHealthy = bounceRatePct <= maxBouncePct;

  // Subtítulo del encabezado
  const headerSubtitle = useMemo(() => {
    const autoSentence = isWarmupPaused
      ? "Los envíos automáticos están en pausa."
      : "Lo automático va solo.";

    const repliesPart =
      unansweredMetricCount === 1
        ? "1 respuesta esperándote"
        : `${formatInt(unansweredMetricCount)} respuestas esperándote`;

    const manualPart =
      totalManualTodayCount === 1
        ? "1 paso manual para hoy"
        : `${formatInt(totalManualTodayCount)} pasos manuales para hoy`;

    if (unansweredMetricCount > 0 && totalManualTodayCount > 0) {
      return `Hay ${repliesPart} y ${manualPart}. ${autoSentence}`;
    }
    if (unansweredMetricCount > 0) {
      return `Hay ${repliesPart}. ${autoSentence}`;
    }
    if (pendingManualSteps.length > 0) {
      const pendingText =
        pendingManualSteps.length === 1
          ? "1 paso manual pendiente para hoy"
          : `${formatInt(pendingManualSteps.length)} pasos manuales pendientes para hoy`;
      return `Tenés ${pendingText} y ninguna respuesta pendiente. ${autoSentence}`;
    }
    return `No tenés respuestas ni pasos manuales pendientes para hoy. ${autoSentence}`;
  }, [
    unansweredMetricCount,
    totalManualTodayCount,
    pendingManualSteps.length,
    isWarmupPaused,
  ]);

  // Etapas de pipeline proporcionales al máximo
  const pipelineStages = useMemo(() => {
    const inSequence = stats?.inSequence ?? 0;
    const replied = stats?.replied ?? 0;
    const assigned = stats?.assignedToSales ?? 0;
    const unresponsive = stats?.unresponsive ?? 0;
    const maxCount = Math.max(inSequence, replied, assigned, unresponsive, 1);

    return [
      {
        label: "En calentamiento",
        count: inSequence,
        max: maxCount,
        tone: "olive" as const,
      },
      {
        label: "Respondieron",
        count: replied,
        max: maxCount,
        tone: "amber" as const,
      },
      {
        label: "Derivados a comercial",
        count: assigned,
        max: maxCount,
        tone: "ink" as const,
      },
      {
        label: "Sin respuesta",
        count: unresponsive,
        max: maxCount,
        tone: "subtle" as const,
      },
    ];
  }, [stats]);

  const handleCompleteManualStep = async (step: ManualStepTodayItem) => {
    if (!canMutate || completingIds.has(step.enrollment_id)) return;

    setManualStepError(null);
    setCompletingIds((prev) => new Set(prev).add(step.enrollment_id));

    const res = await completeManualCadenceStep(step.enrollment_id);

    if (res.success) {
      setManualOverview((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pendingSteps: prev.pendingSteps.filter(
            (s) => s.enrollment_id !== step.enrollment_id
          ),
          completedTodayCount: prev.completedTodayCount + 1,
        };
      });
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(step.enrollment_id);
        return next;
      });
      onStatsChanged();
    } else {
      setCompletingIds((prev) => {
        const next = new Set(prev);
        next.delete(step.enrollment_id);
        return next;
      });
      setManualStepError(res.error || "No se pudo completar el paso manual.");
    }
  };

  const handleOpenForward = (thread: ReplyThreadSummary) => {
    setForwardFeedback(null);
    setForwardingThread(thread);
    setSalesEmailInput((prev) => prev || defaultSalesEmail || "");
    setHandoffNote("");
  };

  const handleConfirmForward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forwardingThread) return;

    setIsSubmittingForward(true);
    setForwardFeedback(null);
    const res = await forwardLeadConversationToSales({
      leadId: forwardingThread.lead_id,
      toEmail: salesEmailInput,
      note: handoffNote.trim() || undefined,
      markAsAssigned: true,
      includeSalesFeedbackLinks: true,
    });
    setIsSubmittingForward(false);

    if (res.success) {
      const contactName =
        [forwardingThread.first_name, forwardingThread.last_name]
          .filter(Boolean)
          .join(" ")
          .trim() || forwardingThread.email;
      setForwardingThread(null);
      setDefaultSalesEmail(salesEmailInput.trim().toLowerCase());
      setForwardFeedback({
        tone: "success",
        text: `Derivaste la conversación de ${contactName} a comercial.`,
      });
      await loadTodayDetails();
      onStatsChanged();
    } else {
      setForwardFeedback({
        tone: "danger",
        text: res.error || "No se pudo derivar la conversación.",
      });
    }
  };

  const handleTogglePause = async () => {
    if (!warmup || !canMutate) return;
    setIsTogglingPause(true);
    setPauseError(null);
    const nextPaused = !isWarmupPaused;
    const res = await updateWarmupControls({ isPaused: nextPaused });
    setIsTogglingPause(false);

    if (res.success) {
      await loadTodayDetails();
      onStatsChanged();
    } else {
      setPauseError(res.error || "No se pudo cambiar el estado de los envíos.");
    }
  };

  const recentFailures = analytics?.recentFailures ?? [];
  const imapError =
    analytics?.imap.configured && analytics.imap.lastError
      ? analytics.imap.lastError
      : null;

  return (
    <div className="max-w-[var(--content-max)] mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="type-overline text-ink-subtle">{headerDateLabel}</div>
          <h1 className="font-display text-[40px] leading-[44px] font-semibold tracking-[-0.025em] text-ink">
            {greetingText}
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">{headerSubtitle}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="lg"
            onClick={() => onNavigate("importer")}
          >
            <Upload className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            Importar leads
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={() => onNavigate("replies")}
          >
            <MessageSquare
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            Atender respuestas
          </Button>
        </div>
      </header>

      {/* Tarjetas métricas superiores */}
      <section aria-label="Resumen de hoy" className="flex flex-wrap gap-4">
        {/* 1. Protagonista lima */}
        <Card
          as="div"
          variant="brand"
          className="flex-[1_1_220px] p-5 flex flex-col gap-2"
        >
          <div className="flex justify-between items-center text-on-brand">
            <span className="type-overline text-on-brand">Respuestas sin atender</span>
            <MessageSquare
              className="w-5 h-5 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </div>
          <div className="font-display tabular-nums text-[36px] leading-[40px] font-semibold tracking-[-0.03em] text-on-brand">
            {formatInt(unansweredMetricCount)}
          </div>
          <div className="text-[12px] leading-[16px] text-on-brand">
            {oldestPendingReceivedAt
              ? `La más antigua llegó ${formatRelativeTime(
                  oldestPendingReceivedAt,
                  false
                )}`
              : unansweredMetricCount > 0
                ? "Revisalas en la bandeja"
                : "Estás al día con la bandeja"}
          </div>
        </Card>

        {/* 2. Envíos de hoy */}
        <GlassPanel
          as="div"
          variant="light"
          radius="lg"
          className="flex-[1_1_220px] p-5 flex flex-col gap-2"
        >
          <div className="flex justify-between items-center text-ink-muted">
            <span className="type-overline text-ink-muted">Envíos de hoy</span>
            <Send className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          </div>
          <div className="font-display tabular-nums text-[36px] leading-[40px] font-semibold tracking-[-0.03em] text-ink">
            {formatInt(sentToday)}{" "}
            <span className="text-[18px] leading-[26px] font-medium text-ink-muted">
              de {formatInt(dailyLimit)}
            </span>
          </div>
          <ProgressBar
            value={sentToday}
            max={dailyLimit}
            label="Cupo diario usado"
            tone="olive"
          />
        </GlassPanel>

        {/* 3. Pasos manuales */}
        <GlassPanel
          as="div"
          variant="light"
          radius="lg"
          className="flex-[1_1_220px] p-5 flex flex-col gap-2"
        >
          <div className="flex justify-between items-center text-ink-muted">
            <span className="type-overline text-ink-muted">Pasos manuales</span>
            <CheckSquare
              className="w-5 h-5 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </div>
          <div className="font-display tabular-nums text-[36px] leading-[40px] font-semibold tracking-[-0.03em] text-ink">
            {manualOverview ? formatInt(totalManualTodayCount) : "—"}
          </div>
          <div className="text-[12px] leading-[16px] text-ink-muted tabular-nums">
            {!manualOverview
              ? "LinkedIn · cargando…"
              : completedManualTodayCount > 0
                ? `LinkedIn · ${formatInt(completedManualTodayCount)} ${
                    completedManualTodayCount === 1
                      ? "ya completado"
                      : "ya completados"
                  }`
                : pendingManualSteps.length > 0
                  ? `LinkedIn · ${
                      pendingManualSteps.length === 1
                        ? "pendiente hoy"
                        : "pendientes hoy"
                    }`
                  : "LinkedIn · al día por hoy"}
          </div>
        </GlassPanel>

        {/* 4. Rebote (7 días) */}
        <GlassPanel
          as="div"
          variant="light"
          radius="lg"
          className="flex-[1_1_220px] p-5 flex flex-col gap-2"
        >
          <div className="flex justify-between items-center text-ink-muted">
            <span className="type-overline text-ink-muted">Rebote (7 días)</span>
            <LineChart
              className="w-5 h-5 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </div>
          <div className="font-display tabular-nums text-[36px] leading-[40px] font-semibold tracking-[-0.03em] text-ink">
            {manualOverview || analytics ? `${formatDecimal(bounceRatePct)} %` : "—"}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-[16px]">
            {manualOverview || analytics ? (
              isBounceHealthy ? (
                <Badge tone="success">
                  <Check
                    className="w-3 h-3 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  Dentro del límite
                </Badge>
              ) : (
                <Badge tone="danger">
                  <AlertTriangle
                    className="w-3 h-3 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  Sobre el límite
                </Badge>
              )
            ) : (
              <Badge tone="neutral">Calculando</Badge>
            )}
            <span className="text-ink-muted whitespace-nowrap tabular-nums">
              pausa al {formatThresholdPct(maxBouncePct)} %
            </span>
          </div>
        </GlassPanel>
      </section>

      {/* Cuerpo principal */}
      <div className="flex flex-col gap-6">
        {/* Tabla: Respuestas para atender (superficie sólida) */}
        <Card aria-labelledby="t-resp" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2
                id="t-resp"
                className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
              >
                Respuestas para atender
              </h2>
              <p className="text-[13px] leading-[18px] text-ink-muted">
                Ordenadas por interés: primero las que pueden convertirse en venta.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onNavigate("replies")}
            >
              Ver bandeja completa
              <ArrowRight
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </Button>
          </div>

          {forwardFeedback && !forwardingThread && (
            <div
              role="status"
              className={`mx-5 mb-4 px-4 py-3 rounded-md flex items-center justify-between gap-3 text-[13px] leading-[18px] ${
                forwardFeedback.tone === "success"
                  ? "bg-success-bg text-success-fg"
                  : "bg-danger-bg text-danger-fg"
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                {forwardFeedback.tone === "success" ? (
                  <Check className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                )}
                {forwardFeedback.text}
              </span>
              <button
                type="button"
                onClick={() => setForwardFeedback(null)}
                aria-label="Cerrar aviso"
                className="w-8 h-8 rounded-sm flex items-center justify-center cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>
          )}

          {forwardingThread && (
            <form
              onSubmit={handleConfirmForward}
              className="mx-5 mb-5 p-4 rounded-md bg-surface-muted border border-border flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-[16px] leading-[24px] font-semibold text-ink">
                    Derivar conversación a comercial
                  </h3>
                  <p className="text-[13px] leading-[18px] text-ink-muted">
                    Se va a reenviar el hilo completo de{" "}
                    <strong className="font-semibold text-ink">
                      {[forwardingThread.first_name, forwardingThread.last_name]
                        .filter(Boolean)
                        .join(" ")
                        .trim() || forwardingThread.email}
                    </strong>{" "}
                    y el lead va a pasar a «Derivados a comercial».
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setForwardingThread(null)}
                  aria-label="Cerrar panel de derivación"
                  className="w-[var(--control-sm)] h-[var(--control-sm)] rounded-sm flex items-center justify-center text-ink-muted hover:bg-surface cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              {forwardFeedback?.tone === "danger" && (
                <div className="px-3 py-2 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>{forwardFeedback.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-[13px] leading-[18px]">
                  <span className="font-semibold text-ink">Correo de comercial</span>
                  <input
                    type="email"
                    required
                    value={salesEmailInput}
                    onChange={(e) => setSalesEmailInput(e.target.value)}
                    placeholder="comercial@latincoming.com"
                    className="h-[var(--control-md)] px-3 rounded-md bg-surface text-ink border border-border-strong text-[14px] leading-[20px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[13px] leading-[18px]">
                  <span className="font-semibold text-ink">
                    Nota interna (opcional)
                  </span>
                  <input
                    type="text"
                    value={handoffNote}
                    onChange={(e) => setHandoffNote(e.target.value)}
                    placeholder="Contexto breve para quien tome el contacto"
                    className="h-[var(--control-md)] px-3 rounded-md bg-surface text-ink border border-border-strong text-[14px] leading-[20px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                  />
                </label>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setForwardingThread(null)}
                  disabled={isSubmittingForward}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={isSubmittingForward}
                >
                  {isSubmittingForward
                    ? "Derivando a comercial…"
                    : "Confirmar derivación"}
                </Button>
              </div>
            </form>
          )}

          <div className="replies-grid replies-header px-5 py-[10px] bg-surface-muted border-t border-border">
            <span className="type-overline text-ink-subtle">Contacto</span>
            <span className="type-overline text-ink-subtle">Mensaje</span>
            <span className="type-overline text-ink-subtle">Recibida</span>
            <span className="type-overline text-ink-subtle">Acción</span>
          </div>

          {isLoadingToday ? (
            <div className="px-5 py-8 border-t border-border text-[13px] leading-[18px] text-ink-muted">
              Cargando respuestas recientes…
            </div>
          ) : pendingReplies.length === 0 ? (
            <div className="px-5 py-10 border-t border-border flex flex-col items-start sm:items-center sm:text-center gap-2">
              <p className="font-semibold text-ink">
                No tenés respuestas pendientes para atender
              </p>
              <p className="text-[13px] leading-[18px] text-ink-muted max-w-md">
                Cuando una agencia responda tus envíos, va a aparecer acá con acceso
                directo para abrir la conversación o derivarla a comercial.
              </p>
            </div>
          ) : (
            pendingReplies.slice(0, 8).map((thread) => {
              const isOoo = thread.latest_reply_type === "ooo";
              const fullName =
                [thread.first_name, thread.last_name]
                  .filter(Boolean)
                  .join(" ")
                  .trim() || thread.email;
              const companyLine =
                [thread.company_name, thread.company_country]
                  .filter(Boolean)
                  .join(" · ") || thread.email;
              const matchedLead = leadMap.get(thread.lead_id);
              const enrollment = matchedLead?.enrollment;
              const snippet = extractReplySnippet(
                thread.latest_body,
                thread.latest_subject
              );

              return (
                <div
                  key={thread.lead_id}
                  className="replies-grid px-5 py-4 border-t border-border hover:bg-surface-muted transition-colors duration-150"
                >
                  {/* Contacto */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-[13px] font-bold shrink-0 ${
                        isOoo
                          ? "bg-neutral-bg text-neutral-fg"
                          : "bg-success-bg text-success-fg"
                      }`}
                    >
                      {getInitials(
                        thread.first_name,
                        thread.last_name,
                        thread.email
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-ink truncate">{fullName}</div>
                      <div className="text-[13px] leading-[18px] text-ink-muted truncate">
                        {companyLine}
                      </div>
                      <div className="mt-1.5">
                        <Badge tone={isOoo ? "neutral" : "success"}>
                          {isOoo ? "Fuera de oficina" : "Respuesta"}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {/* Mensaje */}
                  <p className="text-[13px] leading-[19px] text-ink line-clamp-2">
                    {isOoo ? snippet : `“${snippet}”`}
                  </p>

                  {/* Recibida */}
                  <div className="tabular-nums">
                    <div className="font-bold text-ink">
                      {formatRelativeTime(thread.latest_received_at, true)}
                    </div>
                    <div className="text-[12px] leading-[16px] text-ink-subtle">
                      {enrollment
                        ? `Paso ${formatInt(
                            enrollment.current_step_order
                          )} de ${formatInt(enrollment.total_steps)}`
                        : thread.outbound_count > 0
                          ? `${formatInt(thread.outbound_count)} ${
                              thread.outbound_count === 1
                                ? "envío previo"
                                : "envíos previos"
                            }`
                          : "En bandeja"}
                    </div>
                  </div>

                  {/* Acción */}
                  <div className="replies-actions flex flex-col gap-2 items-stretch">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenConversation(thread.lead_id)}
                    >
                      {isOoo ? "Ver conversación" : "Responder"}
                    </Button>
                    {!isOoo && canMutate && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleOpenForward(thread)}
                      >
                        Derivar a comercial
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </Card>

        {/* Grilla inferior: columna izquierda (Pasos manuales + Pipeline) + aside derecho de vidrio */}
        <div className="flex flex-wrap gap-6 items-start">
          {/* Columna izquierda */}
          <div className="flex-[1_1_380px] min-w-0 flex flex-col gap-6">
            {/* Pasos manuales de hoy */}
            <Card aria-labelledby="t-man" className="overflow-hidden">
              <div className="p-5">
                <h2
                  id="t-man"
                  className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
                >
                  Pasos manuales de hoy
                </h2>
                <p className="text-[13px] leading-[18px] text-ink-muted">
                  Marcalos al terminar: la secuencia sigue sola con el próximo paso.
                </p>
              </div>

              {manualStepError && (
                <div className="mx-5 mb-4 px-3 py-2 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>{manualStepError}</span>
                </div>
              )}

              {isLoadingToday ? (
                <div className="px-5 py-6 border-t border-border text-[13px] leading-[18px] text-ink-muted">
                  Cargando pasos manuales de hoy…
                </div>
              ) : pendingManualSteps.length === 0 ? (
                <div className="px-5 py-6 border-t border-border text-[13px] leading-[18px] text-ink-muted">
                  {completedManualTodayCount > 0
                    ? `Ya completaste ${
                        completedManualTodayCount === 1
                          ? "el paso manual de hoy"
                          : `los ${formatInt(
                              completedManualTodayCount
                            )} pasos manuales de hoy`
                      }.`
                    : "No tenés pasos manuales de LinkedIn pendientes para hoy."}
                </div>
              ) : (
                <>
                  {pendingManualSteps.map((step) => {
                    const isCompleting = completingIds.has(step.enrollment_id);
                    const metaLine = [
                      step.company_name,
                      step.company_country,
                      `paso ${formatInt(step.step_order)} de ${formatInt(
                        step.total_steps
                      )}`,
                    ]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <label
                        key={step.enrollment_id}
                        title={step.instructions_preview || undefined}
                        className="flex items-center gap-4 px-5 py-4 border-t border-border hover:bg-surface-muted transition-colors duration-150 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={isCompleting}
                          disabled={!canMutate || isCompleting}
                          onChange={() => handleCompleteManualStep(step)}
                          className="manual-step-checkbox shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-45 disabled:cursor-not-allowed"
                        />
                        <span className="flex-1 min-w-0">
                          <span className="block font-semibold text-ink truncate">
                            {step.action_title}
                          </span>
                          <span className="block text-[12px] leading-[16px] text-ink-subtle tabular-nums truncate">
                            {metaLine}
                          </span>
                        </span>
                        {step.linkedin_url ? (
                          <a
                            href={step.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Abrir perfil de LinkedIn de ${step.first_name}`}
                            className="rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring shrink-0"
                          >
                            <Badge
                              tone="brand-soft"
                              className="hover:bg-brand hover:text-on-brand transition-colors duration-150"
                            >
                              LinkedIn
                            </Badge>
                          </a>
                        ) : (
                          <Badge tone="brand-soft" className="shrink-0">
                            LinkedIn
                          </Badge>
                        )}
                      </label>
                    );
                  })}

                  {completedManualTodayCount > 0 && (
                    <div className="px-5 py-3 border-t border-border bg-surface-muted text-[13px] leading-[18px] text-ink-muted tabular-nums">
                      {completedManualTodayCount === 1
                        ? "Otro paso ya está completado hoy."
                        : `Otros ${formatInt(
                            completedManualTodayCount
                          )} pasos ya están completados hoy.`}
                    </div>
                  )}
                </>
              )}
            </Card>

            {/* Pipeline ahora */}
            <Card aria-labelledby="t-pip" className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                  <h2
                    id="t-pip"
                    className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
                  >
                    Pipeline ahora
                  </h2>
                  <p className="text-[13px] leading-[18px] text-ink-muted">
                    Cuántos leads hay en cada etapa.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate("kanban")}
                >
                  Abrir pipeline
                  <ArrowRight
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                </Button>
              </div>

              <div className="flex flex-col gap-5 p-5 border-t border-border text-[14px] leading-[20px]">
                {pipelineStages.map((stage) => (
                  <div key={stage.label} className="flex flex-col gap-2">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="text-ink">{stage.label}</span>
                      <span className="tabular-nums font-bold text-ink">
                        {formatInt(stage.count)}
                      </span>
                    </div>
                    <ProgressBar
                      value={stage.count}
                      max={stage.max}
                      label={`${stage.label}: ${formatInt(stage.count)} leads`}
                      tone={stage.tone}
                    />
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Panel lateral de resumen en vidrio */}
          <GlassPanel
            as="aside"
            variant="light"
            radius="xl"
            aria-label="Estado de los envíos"
            className="flex-[1_1_340px] min-w-0 p-6 flex flex-col gap-5"
          >
            {/* Envíos automáticos */}
            <section aria-labelledby="t-env" className="flex flex-col gap-4">
              <h2
                id="t-env"
                className="font-display text-[16px] leading-[24px] font-semibold text-ink"
              >
                Envíos automáticos
              </h2>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-display tabular-nums text-[18px] leading-[26px] font-semibold text-ink">
                    {formatInt(sentToday)} de {formatInt(dailyLimit)}
                  </span>
                  <span className="tabular-nums text-[12px] leading-[16px] text-ink-muted">
                    {formatInt(remainingToday)}{" "}
                    {remainingToday === 1 ? "restante" : "restantes"}
                  </span>
                </div>
                <ProgressBar
                  value={sentToday}
                  max={dailyLimit}
                  label="Cupo diario usado"
                  tone="olive"
                />
              </div>

              <div className="flex flex-col gap-2 text-[13px] leading-[18px]">
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Ventana de envío</span>
                  <span className="tabular-nums font-semibold text-ink">
                    {warmup
                      ? `${warmup.send_window_start} – ${warmup.send_window_end}`
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-ink-muted">Próximo envío</span>
                  <span className="tabular-nums font-semibold text-ink">
                    {nextSendLabel}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-ink-muted">Estado</span>
                  {!warmup ? (
                    <Badge tone="neutral">Cargando</Badge>
                  ) : isWarmupPaused ? (
                    <Badge tone="warning">En pausa</Badge>
                  ) : !canSendQuota ? (
                    <Badge tone="neutral">Cupo completo</Badge>
                  ) : scheduleCheck.allowed ? (
                    <Badge tone="success">
                      <Check
                        className="w-3 h-3 shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      Enviando
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Fuera de ventana</Badge>
                  )}
                </div>
              </div>

              {pauseError && (
                <p className="text-[12px] leading-[16px] text-danger-fg">
                  {pauseError}
                </p>
              )}

              {canMutate && (
                <Button
                  variant="secondary"
                  onClick={handleTogglePause}
                  disabled={!warmup || isTogglingPause}
                >
                  {isTogglingPause
                    ? "Actualizando estado…"
                    : isWarmupPaused
                      ? "Reanudar envíos automáticos"
                      : "Pausar envíos de hoy"}
                </Button>
              )}
            </section>

            <div className="glass-divider" />

            {/* Algo para revisar */}
            <section aria-labelledby="t-sal" className="flex flex-col gap-3">
              <h2
                id="t-sal"
                className="font-display text-[16px] leading-[24px] font-semibold text-ink"
              >
                Algo para revisar
              </h2>

              {recentFailures.length > 0 ? (
                <div className="flex gap-3 p-[14px] rounded-lg bg-warning-bg text-warning-fg">
                  <AlertTriangle
                    className="w-5 h-5 shrink-0 mt-0.5"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-1 text-[13px] leading-[18px] min-w-0">
                    <strong className="font-semibold">
                      {formatInt(recentFailures.length)}{" "}
                      {recentFailures.length === 1
                        ? "envío fallido reciente"
                        : "envíos fallidos recientes"}
                    </strong>
                    <span className="break-words">
                      Último intento a {recentFailures[0].lead_email}
                      {recentFailures[0].error_message
                        ? `: ${recentFailures[0].error_message}`
                        : "."}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate("analytics")}
                      className="text-warning-fg font-bold underline text-left mt-1 cursor-pointer w-fit rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      Ver fallos en analítica
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 p-[14px] rounded-lg bg-glass-fill-strong text-ink-muted text-[13px] leading-[18px]">
                  <Check
                    className="w-5 h-5 shrink-0 text-success-fg"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>Sin envíos fallidos registrados recientemente.</span>
                </div>
              )}

              {imapError && (
                <div className="flex gap-3 p-[14px] rounded-lg bg-danger-bg text-danger-fg">
                  <AlertTriangle
                    className="w-5 h-5 shrink-0 mt-0.5"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-1 text-[13px] leading-[18px] min-w-0">
                    <strong className="font-semibold">
                      Error al sincronizar respuestas por IMAP
                    </strong>
                    <span className="break-words">{imapError}</span>
                    <button
                      type="button"
                      onClick={() => onNavigate("analytics")}
                      className="text-danger-fg font-bold underline text-left mt-1 cursor-pointer w-fit rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      Revisar conexión en analítica
                    </button>
                  </div>
                </div>
              )}
            </section>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}
