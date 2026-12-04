"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  updateWarmupControls,
  triggerOutreachBatchAction,
  type SourceWithStats,
  type WarmupSettingsSummary,
} from "@/app/actions/analytics";
import {
  createLeadSource,
  updateLeadSourceSchedule,
} from "@/app/actions/sources";
import {
  getArgentinaNowParts,
  isWithinArgentinaSchedule,
} from "@/lib/schedule";
import { type Cadence, type Lead } from "@/types/database";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow,
  Field,
  ModalDialog,
  SegmentedControl,
} from "@/app/components/ui";
import {
  AlertTriangle,
  Check,
  Clock,
  Loader2,
  Plus,
  X,
} from "lucide-react";

export type SendingPanelMode = "schedule" | "bases" | "tests";

export interface SendingSchedulePanelProps {
  mode?: SendingPanelMode;
  warmup: WarmupSettingsSummary;
  sources: SourceWithStats[];
  leads?: Lead[];
  cadences?: Cadence[];
  onRefresh: () => Promise<void>;
  onSourcesUpdated?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

interface BatchRunItem {
  status: string;
  leadEmail: string;
  leadName?: string;
  companyLine?: string;
  cadenceName?: string;
  subject?: string;
  baseName: string;
  stepOrder: number;
  note?: string;
}

interface BatchRunOutput {
  dryRun?: boolean;
  argTime?: string;
  runClockShort?: string;
  message?: string;
  processed?: number;
  skippedByScheduleCount?: number;
  results?: BatchRunItem[];
}

const DAYS_OF_WEEK = [
  { id: 1, short: "Lun" },
  { id: 2, short: "Mar" },
  { id: 3, short: "Mié" },
  { id: 4, short: "Jue" },
  { id: 5, short: "Vie" },
  { id: 6, short: "Sáb" },
  { id: 7, short: "Dom" },
];

const SCHEDULE_MODE_OPTIONS: Array<{
  value: "global" | "custom";
  label: string;
}> = [
  { value: "global", label: "Usar horario general" },
  { value: "custom", label: "Horario propio" },
];

function toggleDay(days: number[], dayId: number): number[] {
  if (days.includes(dayId)) {
    const next = days.filter((d) => d !== dayId);
    return next.length > 0 ? next : days;
  }
  return [...days, dayId].sort((a, b) => a - b);
}

function formatDaysLabel(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const key = sorted.join(",");
  if (key === "1,2,3,4,5") return "Lun a Vie";
  if (key === "1,2,3,4,5,6") return "Lun a Sáb";
  if (key === "1,2,3,4,5,6,7") return "Todos los días";
  return sorted
    .map((id) => DAYS_OF_WEEK.find((d) => d.id === id)?.short || String(id))
    .join(", ");
}

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function formatArgNowHuman(): string {
  try {
    return new Date().toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      weekday: "long",
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return getArgentinaNowParts().dateTimeStr;
  }
}

function formatArgClockShort(date = new Date()): string {
  try {
    return date.toLocaleTimeString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return "";
  }
}

function formatLastAutoRun(iso: string | null | undefined): string {
  if (!iso) return "Todavía sin ejecuciones registradas";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Todavía sin ejecuciones registradas";

  const argDateFmt = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const sameArgDay = argDateFmt.format(dt) === argDateFmt.format(new Date());

  const timeStr = dt.toLocaleTimeString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const dayPrefix = sameArgDay
    ? `Hoy, ${timeStr}`
    : `${dt
        .toLocaleDateString("es-AR", {
          timeZone: "America/Argentina/Buenos_Aires",
          day: "numeric",
          month: "short",
        })
        .replace(/\./g, "")}, ${timeStr}`;

  const diffMins = Math.max(0, Math.round((Date.now() - dt.getTime()) / 60000));
  if (diffMins < 1) return `${dayPrefix} · recién`;
  if (diffMins < 60) return `${dayPrefix} · hace ${fmtIntAr(diffMins)} min`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) return `${dayPrefix} · hace ${fmtIntAr(diffHours)} h`;
  const diffDays = Math.round(diffHours / 24);
  return `${dayPrefix} · hace ${fmtIntAr(diffDays)} ${
    diffDays === 1 ? "día" : "días"
  }`;
}

function extractSubjectFromNote(note?: string): string {
  if (!note) return "—";
  const trimmed = note.trim();
  if (!trimmed.startsWith("Asunto:")) return trimmed;
  return trimmed
    .replace(/^Asunto:\s*/i, "")
    .replace(/\s*\((?:Texto Plano|HTML)\)\s*$/i, "")
    .trim();
}

export function SendingSchedulePanel({
  mode = "schedule",
  warmup,
  sources,
  leads = [],
  cadences = [],
  onRefresh,
  onSourcesUpdated,
  onDirtyChange,
}: SendingSchedulePanelProps) {
  const [argNowLabel, setArgNowLabel] = useState<string>(() =>
    formatArgNowHuman()
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setArgNowLabel(formatArgNowHuman());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Estado editable: Agenda general (pestaña Horarios)
  const [senderEmail, setSenderEmail] = useState(warmup.sender_email);
  const [replyToEmail, setReplyToEmail] = useState(warmup.reply_to_email || "");
  const [globalDays, setGlobalDays] = useState<number[]>(warmup.active_days);
  const [globalStart, setGlobalStart] = useState(warmup.send_window_start);
  const [globalEnd, setGlobalEnd] = useState(warmup.send_window_end);
  const [dailyLimit, setDailyLimit] = useState(warmup.current_daily_limit);
  const [batchSize, setBatchSize] = useState(warmup.batch_size);
  const [minInterval, setMinInterval] = useState(warmup.min_interval_minutes);
  const [minDelay, setMinDelay] = useState(warmup.min_delay_seconds);
  const [maxDelay, setMaxDelay] = useState(warmup.max_delay_seconds);
  const [maxBounce, setMaxBounce] = useState(warmup.max_bounce_rate_pct);
  const [sendPlainText, setSendPlainText] = useState(warmup.send_plain_text);
  const [includeUnsubscribe, setIncludeUnsubscribe] = useState(
    warmup.include_unsubscribe_footer
  );
  const [isSavingGlobal, setIsSavingGlobal] = useState(false);

  // Modal: Editar base (pestaña Bases y mercados)
  const [editingBase, setEditingBase] = useState<SourceWithStats | null>(null);
  const [baseName, setBaseName] = useState("");
  const [baseCustom, setBaseCustom] = useState(false);
  const [baseDays, setBaseDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [baseStart, setBaseStart] = useState("09:00");
  const [baseEnd, setBaseEnd] = useState("18:00");
  const [basePaused, setBasePaused] = useState(false);
  const [isSavingBase, setIsSavingBase] = useState(false);

  // Modal: Nueva base (pestaña Bases y mercados)
  const [isNewBaseOpen, setIsNewBaseOpen] = useState(false);
  const [newBaseName, setNewBaseName] = useState("");
  const [newBaseDesc, setNewBaseDesc] = useState("");
  const [newBaseCost, setNewBaseCost] = useState("0");
  const [newBaseCustom, setNewBaseCustom] = useState(false);
  const [newBaseDays, setNewBaseDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [newBaseStart, setNewBaseStart] = useState("09:00");
  const [newBaseEnd, setNewBaseEnd] = useState("18:00");
  const [isCreatingBase, setIsCreatingBase] = useState(false);

  // Pruebas (pestaña Pruebas)
  const [isSimulating, setIsSimulating] = useState(false);
  const [isSendingReal, setIsSendingReal] = useState(false);
  const [isConfirmRealBatchOpen, setIsConfirmRealBatchOpen] = useState(false);
  const [testSkipDelay, setTestSkipDelay] = useState(false);
  const [simOutput, setSimOutput] = useState<BatchRunOutput | null>(null);
  const [realOutput, setRealOutput] = useState<BatchRunOutput | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Limpiar avisos transitorios al cambiar de subpestaña
  useEffect(() => {
    setFeedback(null);
  }, [mode]);

  // Sincronizar cuando se refresca warmup desde DB
  useEffect(() => {
    setSenderEmail(warmup.sender_email);
    setReplyToEmail(warmup.reply_to_email || "");
    setGlobalDays(warmup.active_days);
    setGlobalStart(warmup.send_window_start);
    setGlobalEnd(warmup.send_window_end);
    setDailyLimit(warmup.current_daily_limit);
    setBatchSize(warmup.batch_size);
    setMinInterval(warmup.min_interval_minutes);
    setMinDelay(warmup.min_delay_seconds);
    setMaxDelay(warmup.max_delay_seconds);
    setMaxBounce(warmup.max_bounce_rate_pct);
    setSendPlainText(warmup.send_plain_text);
    setIncludeUnsubscribe(warmup.include_unsubscribe_footer);
  }, [warmup]);

  const isGlobalDirty = useMemo(() => {
    const daysA = [...globalDays].sort((a, b) => a - b).join(",");
    const daysB = [...(warmup.active_days || [])]
      .sort((a, b) => a - b)
      .join(",");
    return (
      senderEmail.trim() !== warmup.sender_email.trim() ||
      replyToEmail.trim() !== (warmup.reply_to_email || "").trim() ||
      daysA !== daysB ||
      globalStart !== warmup.send_window_start ||
      globalEnd !== warmup.send_window_end ||
      Number(dailyLimit) !== Number(warmup.current_daily_limit) ||
      Number(batchSize) !== Number(warmup.batch_size) ||
      Number(minInterval) !== Number(warmup.min_interval_minutes) ||
      Number(minDelay) !== Number(warmup.min_delay_seconds) ||
      Number(maxDelay) !== Number(warmup.max_delay_seconds) ||
      Number(maxBounce) !== Number(warmup.max_bounce_rate_pct) ||
      Boolean(sendPlainText) !== Boolean(warmup.send_plain_text) ||
      Boolean(includeUnsubscribe) !== Boolean(warmup.include_unsubscribe_footer)
    );
  }, [
    senderEmail,
    replyToEmail,
    globalDays,
    globalStart,
    globalEnd,
    dailyLimit,
    batchSize,
    minInterval,
    minDelay,
    maxDelay,
    maxBounce,
    sendPlainText,
    includeUnsubscribe,
    warmup,
  ]);

  useEffect(() => {
    onDirtyChange?.(isGlobalDirty);
  }, [isGlobalDirty, onDirtyChange]);

  useEffect(() => {
    if (!isGlobalDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isGlobalDirty]);

  // Índices rápidos para cruzar emails simulados con leads y secuencias reales en cliente
  const leadByEmail = useMemo(() => {
    const map = new Map<string, Lead>();
    leads.forEach((l) => {
      if (l.email) map.set(l.email.trim().toLowerCase(), l);
    });
    return map;
  }, [leads]);

  const cadenceById = useMemo(() => {
    const map = new Map<string, Cadence>();
    cadences.forEach((c) => map.set(c.id, c));
    return map;
  }, [cadences]);

  const handleDiscardGlobal = () => {
    setSenderEmail(warmup.sender_email);
    setReplyToEmail(warmup.reply_to_email || "");
    setGlobalDays(warmup.active_days);
    setGlobalStart(warmup.send_window_start);
    setGlobalEnd(warmup.send_window_end);
    setDailyLimit(warmup.current_daily_limit);
    setBatchSize(warmup.batch_size);
    setMinInterval(warmup.min_interval_minutes);
    setMinDelay(warmup.min_delay_seconds);
    setMaxDelay(warmup.max_delay_seconds);
    setMaxBounce(warmup.max_bounce_rate_pct);
    setSendPlainText(warmup.send_plain_text);
    setIncludeUnsubscribe(warmup.include_unsubscribe_footer);
    setFeedback(null);
  };

  const handleSaveGlobal = async () => {
    setIsSavingGlobal(true);
    setFeedback(null);
    try {
      const res = await updateWarmupControls({
        senderEmail: senderEmail.trim(),
        replyToEmail: replyToEmail.trim(),
        dailyLimit,
        activeDays: globalDays,
        sendWindowStart: globalStart,
        sendWindowEnd: globalEnd,
        batchSize,
        minIntervalMinutes: minInterval,
        minDelaySeconds: minDelay,
        maxDelaySeconds: maxDelay,
        maxBounceRatePct: maxBounce,
        sendPlainText,
        includeUnsubscribeFooter: includeUnsubscribe,
      });

      if (res.success) {
        setFeedback({
          type: "ok",
          text: "Agenda general guardada.",
        });
        await onRefresh();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo guardar la agenda general.",
        });
      }
    } finally {
      setIsSavingGlobal(false);
    }
  };

  const handleOpenEditBase = (src: SourceWithStats) => {
    setEditingBase(src);
    setBaseName(src.name);
    setBaseCustom(Boolean(src.use_custom_schedule));
    setBaseDays(
      Array.isArray(src.active_days) && src.active_days.length > 0
        ? src.active_days
        : warmup.active_days || [1, 2, 3, 4, 5]
    );
    setBaseStart(src.send_window_start || warmup.send_window_start || "09:00");
    setBaseEnd(src.send_window_end || warmup.send_window_end || "18:00");
    setBasePaused(Boolean(src.is_sending_paused));
  };

  const handleSaveBaseModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBase) return;
    setIsSavingBase(true);
    setFeedback(null);
    try {
      const res = await updateLeadSourceSchedule(editingBase.id, {
        name: baseName.trim(),
        use_custom_schedule: baseCustom,
        active_days: baseDays,
        send_window_start: baseStart,
        send_window_end: baseEnd,
        is_sending_paused: basePaused,
      });

      if (res.success) {
        const updatedName = baseName.trim() || editingBase.name;
        setEditingBase(null);
        setFeedback({
          type: "ok",
          text: `Base «${updatedName}» actualizada.`,
        });
        await onRefresh();
        onSourcesUpdated?.();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo actualizar la base.",
        });
      }
    } finally {
      setIsSavingBase(false);
    }
  };

  const handleCreateBase = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingBase(true);
    setFeedback(null);
    try {
      const res = await createLeadSource({
        name: newBaseName.trim(),
        description: newBaseDesc.trim(),
        annual_cost_usd: Number(newBaseCost) || 0,
        use_custom_schedule: newBaseCustom,
        active_days: newBaseDays,
        send_window_start: newBaseStart,
        send_window_end: newBaseEnd,
      });

      if (res.success) {
        setIsNewBaseOpen(false);
        setNewBaseName("");
        setNewBaseDesc("");
        setNewBaseCost("0");
        setNewBaseCustom(false);
        setFeedback({
          type: "ok",
          text: `Base «${res.data?.name || newBaseName}» creada.`,
        });
        await onRefresh();
        onSourcesUpdated?.();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo crear la base.",
        });
      }
    } finally {
      setIsCreatingBase(false);
    }
  };

  const handleSimulateBatch = async () => {
    setIsSimulating(true);
    setFeedback(null);
    try {
      const res = await triggerOutreachBatchAction({
        dryRun: true,
        force: false,
        skipDelay: true,
      });
      if (res.success) {
        setSimOutput({
          ...res.summary,
          runClockShort: formatArgClockShort(),
        });
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo simular la tanda.",
        });
      }
    } finally {
      setIsSimulating(false);
    }
  };

  const handleExecuteRealBatch = async () => {
    setIsConfirmRealBatchOpen(false);
    setIsSendingReal(true);
    setRealOutput(null);
    setFeedback(null);
    try {
      const res = await triggerOutreachBatchAction({
        dryRun: false,
        force: false,
        skipDelay: testSkipDelay,
      });
      if (res.success) {
        setRealOutput({
          ...res.summary,
          runClockShort: formatArgClockShort(),
        });
        await onRefresh();
        onSourcesUpdated?.();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo enviar la tanda.",
        });
      }
    } finally {
      setIsSendingReal(false);
    }
  };

  const simResults = useMemo(() => {
    const raw = simOutput?.results || [];
    const orderRank = (status: string) => {
      if (status === "dry_run_ready") return 0;
      if (status === "skipped_outside_schedule") return 1;
      if (status === "skipped_paused_base") return 2;
      return 3;
    };
    return [...raw].sort((a, b) => orderRank(a.status) - orderRank(b.status));
  }, [simOutput]);

  const simWouldSendCount = simResults.filter(
    (r) => r.status === "dry_run_ready"
  ).length;
  const simScheduleSkippedInResults = simResults.filter(
    (r) =>
      r.status === "skipped_outside_schedule" ||
      r.status === "skipped_paused_base"
  ).length;
  const simOtherOmittedCount = simResults.filter(
    (r) =>
      r.status !== "dry_run_ready" &&
      r.status !== "skipped_outside_schedule" &&
      r.status !== "skipped_paused_base"
  ).length;
  const simTotalOmittedCount =
    Math.max(simOutput?.skippedByScheduleCount ?? 0, simScheduleSkippedInResults) +
    simOtherOmittedCount;

  const displayedEditDays = baseCustom
    ? baseDays
    : warmup.active_days || [1, 2, 3, 4, 5];
  const displayedEditStart = baseCustom
    ? baseStart
    : warmup.send_window_start || "09:00";
  const displayedEditEnd = baseCustom
    ? baseEnd
    : warmup.send_window_end || "18:00";
  const isEditOvernight = displayedEditStart > displayedEditEnd;

  const isNewOvernight = newBaseStart > newBaseEnd;

  return (
    <div className="flex flex-col gap-6">
      {/* Aviso fijo de hora Argentina en Horarios, Bases y Pruebas */}
      <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-info-bg text-info-fg text-[14px] leading-[20px]">
        <Clock
          className="w-4 h-4 shrink-0"
          strokeWidth={1.9}
          aria-hidden="true"
        />
        <span>
          {mode === "schedule"
            ? "Todos los horarios son en hora Argentina (UTC-3)."
            : "Los horarios son en hora Argentina (UTC-3)."}{" "}
          Ahora: {argNowLabel}.
        </span>
      </div>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={cn(
            "px-4 py-3 rounded-md text-[13px] leading-[18px] flex items-center justify-between gap-3",
            feedback.type === "ok"
              ? "bg-success-bg text-success-fg"
              : "bg-danger-bg text-danger-fg"
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <Check
                className="w-4 h-4 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setFeedback(null)}
            className="w-7 h-7 rounded-sm inline-flex items-center justify-center hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ================================================================
          PESTAÑA 2: HORARIOS (solo Agenda general)
         ================================================================ */}
      {mode === "schedule" && (
        <Card
          as="section"
          aria-label="Agenda general"
          className="p-6 flex flex-col gap-6"
        >
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                Agenda general
              </h2>
              <p className="text-[14px] leading-[20px] text-ink-muted">
                Vale para todas las bases que usan el horario general y para los
                contactos sin base.
              </p>
            </div>
            {isGlobalDirty && (
              <span className="text-[13px] leading-[18px] text-ink-muted">
                Cambios sin guardar
              </span>
            )}
          </header>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Remitente (From)</span>
              <Field
                type="text"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="Verónica Bravo <vbravo@tudominio.com>"
                className="font-normal"
              />
              <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                Acepta solo el correo o «Nombre &lt;correo@dominio.com&gt;». El
                dominio debe estar verificado en Resend.
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Responder a (Reply-To)</span>
              <Field
                type="text"
                value={replyToEmail}
                onChange={(e) => setReplyToEmail(e.target.value)}
                placeholder="Dejalo vacío para responder al mismo remitente"
                className="font-normal"
              />
              <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                Casilla que recibe las respuestas de los leads. Si lo dejás
                vacío, responden directo al remitente (From).
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Desde (hora Argentina)</span>
              <Field
                type="time"
                value={globalStart}
                onChange={(e) => setGlobalStart(e.target.value)}
                className="font-normal tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Hasta (hora Argentina)</span>
              <Field
                type="time"
                value={globalEnd}
                onChange={(e) => setGlobalEnd(e.target.value)}
                className="font-normal tabular-nums"
              />
              <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                Admite horarios nocturnos, por ejemplo 22:00 a 05:00.
              </span>
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-semibold text-ink">
              Días de envío
            </span>
            <div
              role="group"
              aria-label="Días de envío"
              className="flex flex-wrap gap-1.5"
            >
              {DAYS_OF_WEEK.map((d) => {
                const active = globalDays.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGlobalDays(toggleDay(globalDays, d.id))}
                    className={cn("day-chip", active && "day-chip-active")}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="border-0 border-t border-border" />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5 items-start">
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Tope diario</span>
              <Field
                type="number"
                min={1}
                max={30}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className="font-normal tabular-nums"
              />
              <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                De 1 a 30 correos por día
              </span>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Correos por tanda</span>
              <Field
                type="number"
                min={1}
                max={15}
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                className="font-normal tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Minutos entre tandas</span>
              <Field
                type="number"
                min={5}
                max={480}
                value={minInterval}
                onChange={(e) => setMinInterval(Number(e.target.value))}
                className="font-normal tabular-nums"
              />
            </label>

            <div className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Pausa entre correos (seg.)</span>
              <div className="flex items-center gap-2">
                <Field
                  type="number"
                  aria-label="Pausa mínima en segundos"
                  min={10}
                  max={300}
                  value={minDelay}
                  onChange={(e) => setMinDelay(Number(e.target.value))}
                  className="font-normal tabular-nums"
                />
                <span className="font-normal text-ink-muted">a</span>
                <Field
                  type="number"
                  aria-label="Pausa máxima en segundos"
                  min={15}
                  max={600}
                  value={maxDelay}
                  onChange={(e) => setMaxDelay(Number(e.target.value))}
                  className="font-normal tabular-nums"
                />
              </div>
              <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                Evita que parezca un envío masivo
              </span>
            </div>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Límite de rebote (%)</span>
              <Field
                type="number"
                step="0.5"
                min={0.5}
                max={10}
                value={maxBounce}
                onChange={(e) => setMaxBounce(Number(e.target.value))}
                className="font-normal tabular-nums"
              />
              <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                Pausa automática si se supera
              </span>
            </label>
          </div>

          <hr className="border-0 border-t border-border" />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="flex gap-3 items-start">
              <button
                type="button"
                role="switch"
                aria-checked={sendPlainText}
                aria-labelledby="sw-plain-title"
                onClick={() => setSendPlainText((prev) => !prev)}
                className={cn(
                  "toggle-switch mt-0.5",
                  sendPlainText && "toggle-switch-on"
                )}
              >
                <span className="toggle-switch-thumb" />
              </button>
              <div>
                <div
                  id="sw-plain-title"
                  className="text-[14px] leading-[20px] font-semibold text-ink"
                >
                  Texto plano, 1 a 1
                </div>
                <div className="text-[12px] leading-[16px] text-ink-muted">
                  Sin diseño: llega más a la bandeja principal.
                </div>
              </div>
            </div>

            <div className="flex gap-3 items-start">
              <button
                type="button"
                role="switch"
                aria-checked={includeUnsubscribe}
                aria-labelledby="sw-unsub-title"
                onClick={() => setIncludeUnsubscribe((prev) => !prev)}
                className={cn(
                  "toggle-switch mt-0.5",
                  includeUnsubscribe && "toggle-switch-on"
                )}
              >
                <span className="toggle-switch-thumb" />
              </button>
              <div>
                <div
                  id="sw-unsub-title"
                  className="text-[14px] leading-[20px] font-semibold text-ink"
                >
                  Pie para darse de baja
                </div>
                <div className="text-[12px] leading-[16px] text-ink-muted">
                  Agrega el enlace de baja a cada correo.
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              size="lg"
              disabled={!isGlobalDirty || isSavingGlobal}
              onClick={handleDiscardGlobal}
            >
              Descartar cambios
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={isSavingGlobal}
              onClick={handleSaveGlobal}
            >
              {isSavingGlobal && (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              )}
              {isSavingGlobal ? "Guardando…" : "Guardar agenda general"}
            </Button>
          </div>
        </Card>
      )}

      {/* ================================================================
          PESTAÑA 3: BASES Y MERCADOS
         ================================================================ */}
      {mode === "bases" && (
        <Card as="section" className="p-0 overflow-hidden">
          <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
            <div className="flex-1 min-w-[260px]">
              <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                Bases y mercados
              </h2>
              <p className="text-[14px] leading-[20px] text-ink-muted">
                Una base es un grupo de leads con el mismo origen o mercado. Si
                necesita otro horario, definilo acá; el resto usa el horario
                general.
              </p>
            </div>

            <div className="whitespace-nowrap">
              <Button
                variant="primary"
                onClick={() => setIsNewBaseOpen(true)}
              >
                <Plus
                  className="w-4 h-4 shrink-0"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                Nueva base
              </Button>
            </div>
          </header>

          <DataTable className="min-w-[860px]">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Base</DataTableHeaderCell>
                <DataTableHeaderCell>Horario</DataTableHeaderCell>
                <DataTableHeaderCell>Días</DataTableHeaderCell>
                <DataTableHeaderCell>Ventana (ART)</DataTableHeaderCell>
                <DataTableHeaderCell>Estado ahora</DataTableHeaderCell>
                <DataTableHeaderCell align="right">
                  <span className="sr-only">Acciones</span>
                </DataTableHeaderCell>
              </tr>
            </DataTableHead>

            <DataTableBody>
              {sources.length === 0 ? (
                <DataTableRow>
                  <DataTableCell
                    colSpan={6}
                    className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                  >
                    Todavía no creaste bases o mercados personalizados.
                  </DataTableCell>
                </DataTableRow>
              ) : (
                sources.map((src) => {
                  const isCustom = Boolean(src.use_custom_schedule);
                  const effDays =
                    isCustom &&
                    Array.isArray(src.active_days) &&
                    src.active_days.length > 0
                      ? src.active_days
                      : warmup.active_days || [1, 2, 3, 4, 5];
                  const effStart = isCustom
                    ? src.send_window_start || "09:00"
                    : warmup.send_window_start || "09:00";
                  const effEnd = isCustom
                    ? src.send_window_end || "18:00"
                    : warmup.send_window_end || "18:00";

                  const windowCheck = isWithinArgentinaSchedule({
                    active_days: effDays,
                    send_window_start: effStart,
                    send_window_end: effEnd,
                  });

                  const isPaused =
                    Boolean(src.is_sending_paused) || warmup.is_paused;

                  return (
                    <DataTableRow key={src.id} className="whitespace-nowrap">
                      <DataTableCell>
                        <div className="font-bold text-ink">{src.name}</div>
                        <div className="text-[12px] leading-[16px] text-ink-muted tabular-nums">
                          {fmtIntAr(src.totalLeads)}{" "}
                          {src.totalLeads === 1 ? "lead" : "leads"} ·{" "}
                          {fmtIntAr(src.inSequenceLeads)} en secuencia
                        </div>
                      </DataTableCell>

                      <DataTableCell>
                        {isCustom ? (
                          <Badge tone="info">Horario propio</Badge>
                        ) : (
                          <Badge tone="neutral">Horario general</Badge>
                        )}
                      </DataTableCell>

                      <DataTableCell className="text-ink-muted">
                        {formatDaysLabel(effDays)}
                      </DataTableCell>

                      <DataTableCell className="tabular-nums">
                        {effStart} a {effEnd}
                      </DataTableCell>

                      <DataTableCell>
                        {isPaused ? (
                          <Badge tone="warning">Pausada</Badge>
                        ) : windowCheck.allowed ? (
                          <Badge tone="success">Enviando</Badge>
                        ) : (
                          <Badge tone="neutral">Fuera de horario</Badge>
                        )}
                      </DataTableCell>

                      <DataTableCell align="right">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleOpenEditBase(src)}
                        >
                          Editar
                        </Button>
                      </DataTableCell>
                    </DataTableRow>
                  );
                })
              )}
            </DataTableBody>
          </DataTable>
        </Card>
      )}

      {/* ================================================================
          PESTAÑA 4: PRUEBAS (tres bloques separados)
         ================================================================ */}
      {mode === "tests" && (
        <div className="flex flex-col gap-6">
          {/* Bloque 1: Simular tanda */}
          <Card as="section" className="p-0 overflow-hidden">
            <header className="px-6 pt-5 pb-4">
              <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                Simular tanda
              </h2>
              <p className="text-[14px] leading-[20px] text-ink-muted mt-0.5">
                Muestra qué se enviaría ahora, sin mandar nada. Es la forma
                segura de revisar horarios y límites.
              </p>
            </header>

            <div className="px-6 pb-5 flex flex-col gap-3">
              <div className="flex flex-wrap gap-3 items-center">
                <Button
                  variant="primary"
                  disabled={isSimulating || isSendingReal}
                  onClick={handleSimulateBatch}
                >
                  {isSimulating && (
                    <Loader2
                      className="w-4 h-4 shrink-0 animate-spin"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  {isSimulating ? "Simulando…" : "Simular tanda"}
                </Button>

                {simOutput && (
                  <span className="text-[13px] leading-[18px] text-ink-muted">
                    Resultado
                    {simOutput.runClockShort
                      ? ` de las ${simOutput.runClockShort}`
                      : ""}
                    :{" "}
                    <strong className="tabular-nums font-semibold text-ink">
                      {fmtIntAr(simWouldSendCount)}
                    </strong>{" "}
                    {simWouldSendCount === 1 ? "se enviaría" : "se enviarían"} ·{" "}
                    <strong className="tabular-nums font-semibold text-ink">
                      {fmtIntAr(simTotalOmittedCount)}
                    </strong>{" "}
                    {simTotalOmittedCount === 1 ? "omitido" : "omitidos"}
                  </span>
                )}
              </div>

              {simOutput?.message && (
                <p className="text-[13px] leading-[18px] text-ink-muted">
                  {simOutput.message}
                </p>
              )}
            </div>

            {simOutput && (
              <DataTable className="min-w-[860px]">
                <DataTableHead>
                  <tr>
                    <DataTableHeaderCell>Lead y agencia</DataTableHeaderCell>
                    <DataTableHeaderCell>Secuencia y paso</DataTableHeaderCell>
                    <DataTableHeaderCell>Asunto</DataTableHeaderCell>
                    <DataTableHeaderCell>Base</DataTableHeaderCell>
                    <DataTableHeaderCell>Resultado</DataTableHeaderCell>
                  </tr>
                </DataTableHead>
                <DataTableBody>
                  {simResults.length === 0 ? (
                    <DataTableRow>
                      <DataTableCell
                        colSpan={5}
                        className="py-8 text-center text-[13px] leading-[18px] text-ink-muted"
                      >
                        {(simOutput.skippedByScheduleCount ?? 0) > 0
                          ? `No hay correos para enviar ahora (${fmtIntAr(
                              simOutput.skippedByScheduleCount ?? 0
                            )} ${
                              simOutput.skippedByScheduleCount === 1
                                ? "contacto omitido"
                                : "contactos omitidos"
                            } por fuera de horario o base pausada).`
                          : simOutput.message ||
                            "No hay pasos listos para enviar en este momento."}
                      </DataTableCell>
                    </DataTableRow>
                  ) : (
                    simResults.map((r, idx) => {
                      const matchedLead = leadByEmail.get(
                        r.leadEmail.trim().toLowerCase()
                      );
                      const fullName =
                        r.leadName ||
                        (matchedLead
                          ? [matchedLead.first_name, matchedLead.last_name]
                              .filter(Boolean)
                              .join(" ")
                              .trim()
                          : "");
                      const companyLine =
                        r.companyLine ||
                        (matchedLead
                          ? [
                              matchedLead.company?.name,
                              matchedLead.company?.country,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : "");
                      const matchedCadence = matchedLead?.enrollment?.cadence_id
                        ? cadenceById.get(matchedLead.enrollment.cadence_id)
                        : undefined;
                      const cadenceTitle =
                        r.cadenceName || matchedCadence?.name || "";
                      const stepLabel = cadenceTitle
                        ? `${cadenceTitle} · paso ${fmtIntAr(r.stepOrder)}`
                        : `Paso ${fmtIntAr(r.stepOrder)}`;
                      const subjectText =
                        r.subject || extractSubjectFromNote(r.note);

                      return (
                        <DataTableRow key={`${r.leadEmail}-${idx}`}>
                          <DataTableCell className="whitespace-nowrap">
                            <div className="font-bold text-ink">
                              {fullName || r.leadEmail}
                            </div>
                            {(companyLine || fullName) && (
                              <div className="text-[13px] leading-[18px] text-ink-muted">
                                {companyLine || r.leadEmail}
                              </div>
                            )}
                          </DataTableCell>

                          <DataTableCell className="whitespace-nowrap">
                            {stepLabel}
                          </DataTableCell>

                          <DataTableCell className="max-w-[340px] truncate">
                            {subjectText}
                          </DataTableCell>

                          <DataTableCell className="whitespace-nowrap text-ink-muted">
                            {r.baseName}
                          </DataTableCell>

                          <DataTableCell className="whitespace-nowrap">
                            {r.status === "dry_run_ready" ? (
                              <Badge tone="success">Se enviaría</Badge>
                            ) : r.status === "skipped_outside_schedule" ? (
                              <Badge tone="neutral">Fuera de horario</Badge>
                            ) : r.status === "skipped_paused_base" ? (
                              <Badge tone="warning">Base pausada</Badge>
                            ) : r.status === "skipped_protected" ? (
                              <Badge tone="warning">Protegido / baja</Badge>
                            ) : r.status === "awaiting_manual_step" ? (
                              <Badge tone="info">Paso manual</Badge>
                            ) : (
                              <Badge tone="neutral">{r.status}</Badge>
                            )}
                          </DataTableCell>
                        </DataTableRow>
                      );
                    })
                  )}
                </DataTableBody>
              </DataTable>
            )}
          </Card>

          {/* Bloque 2: Enviar tanda ahora */}
          <Card
            as="section"
            aria-label="Enviar tanda ahora"
            className="px-6 py-5 flex flex-col gap-4"
          >
            <div>
              <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                Enviar tanda ahora
              </h2>
              <p className="text-[14px] leading-[20px] text-ink-muted mt-0.5">
                Manda correos reales ahora mismo, respetando la ventana horaria
                y el tope diario.
              </p>
            </div>

            <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-warning-bg text-warning-fg text-[14px] leading-[20px]">
              <AlertTriangle
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <span>
                Los correos salen de verdad y no se pueden deshacer. Simulá
                primero.
              </span>
            </div>

            <div className="flex gap-3 items-start">
              <button
                type="button"
                role="switch"
                aria-checked={testSkipDelay}
                aria-labelledby="sw-skip-delay-title"
                onClick={() => setTestSkipDelay((prev) => !prev)}
                className={cn(
                  "toggle-switch mt-0.5",
                  testSkipDelay && "toggle-switch-on"
                )}
              >
                <span className="toggle-switch-thumb" />
              </button>
              <div>
                <div
                  id="sw-skip-delay-title"
                  className="text-[14px] leading-[20px] font-semibold text-ink"
                >
                  Sin espera entre correos (prueba rápida)
                </div>
                <div className="text-[12px] leading-[16px] text-ink-muted">
                  Los manda todos juntos, sin la pausa de{" "}
                  {fmtIntAr(warmup.min_delay_seconds)} a{" "}
                  {fmtIntAr(warmup.max_delay_seconds)} segundos. Usalo solo para
                  probar.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                size="lg"
                disabled={isSendingReal || isSimulating}
                onClick={() => setIsConfirmRealBatchOpen(true)}
              >
                {isSendingReal && (
                  <Loader2
                    className="w-4 h-4 shrink-0 animate-spin"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                )}
                {isSendingReal ? "Enviando tanda…" : "Enviar tanda ahora"}
              </Button>
            </div>

            {realOutput && (
              <div className="p-4 rounded-md bg-surface-muted border border-border flex flex-col gap-1.5 text-[13px] leading-[18px]">
                <div className="flex items-center justify-between gap-2">
                  <strong className="font-semibold text-ink">
                    Resultado de la tanda enviada
                    {realOutput.runClockShort
                      ? ` (${realOutput.runClockShort})`
                      : ""}
                  </strong>
                  <button
                    type="button"
                    aria-label="Cerrar resultado"
                    onClick={() => setRealOutput(null)}
                    className="w-7 h-7 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface cursor-pointer"
                  >
                    <X
                      className="w-4 h-4"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                {realOutput.message && (
                  <p className="text-ink-muted">{realOutput.message}</p>
                )}
                <p className="text-ink-muted tabular-nums">
                  Procesados:{" "}
                  <strong className="text-ink font-semibold">
                    {fmtIntAr(realOutput.processed ?? 0)}
                  </strong>{" "}
                  · Omitidos por horario o pausa:{" "}
                  <strong className="text-ink font-semibold">
                    {fmtIntAr(realOutput.skippedByScheduleCount ?? 0)}
                  </strong>
                </p>
              </div>
            )}
          </Card>

          {/* Bloque 3: Tarea automática del servidor */}
          <Card
            as="section"
            aria-label="Tarea automática"
            className="px-6 py-5 flex flex-wrap gap-4 items-center justify-between"
          >
            <div className="max-w-[640px]">
              <h2 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
                Tarea automática del servidor
              </h2>
              <p className="text-[13px] leading-[18px] text-ink-muted mt-0.5">
                El servidor ejecuta una tanda solo cada 30 minutos. Esta
                pantalla sirve para probar, no hace falta usarla para que los
                correos salgan.
              </p>
            </div>

            <div className="text-left sm:text-right">
              <div className="text-[12px] leading-[16px] text-ink-muted">
                Última tanda automática
              </div>
              <div className="font-bold text-ink">
                {formatLastAutoRun(warmup.last_batch_run_at)}
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ================================================================
          MODALES
         ================================================================ */}

      {/* Modal: Confirmar envío de tanda real */}
      <ModalDialog
        isOpen={isConfirmRealBatchOpen}
        onClose={() => setIsConfirmRealBatchOpen(false)}
        ariaLabelledBy="confirm-real-batch-title"
        maxWidthClassName="max-w-[480px]"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="confirm-real-batch-title"
              className="font-display text-[22px] leading-[28px] font-semibold text-ink"
            >
              Enviar tanda ahora
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
              Los correos van a salir de verdad hacia las casillas de los leads
              que tengan un paso pendiente dentro de horario.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setIsConfirmRealBatchOpen(false)}
            className="w-9 h-9 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>

        {testSkipDelay && (
          <div className="px-3.5 py-2.5 rounded-md bg-warning-bg text-warning-fg text-[13px] leading-[18px]">
            Activaste <strong>Sin espera entre correos</strong>: los mensajes de
            esta tanda saldrán seguidos sin pausa intermedia.
          </div>
        )}

        <footer className="flex justify-end gap-2 pt-1">
          <Button
            variant="secondary"
            size="lg"
            onClick={() => setIsConfirmRealBatchOpen(false)}
          >
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={handleExecuteRealBatch}
          >
            Enviar tanda ahora
          </Button>
        </footer>
      </ModalDialog>

      {/* Modal: Editar base (maqueta envios-bases-editar.html) */}
      <ModalDialog
        isOpen={Boolean(editingBase)}
        onClose={() => {
          if (!isSavingBase) setEditingBase(null);
        }}
        disabledClose={isSavingBase}
        ariaLabelledBy="edit-base-modal-title"
        maxWidthClassName="max-w-[600px]"
      >
        {editingBase && (
          <>
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="edit-base-modal-title"
                  className="font-display text-[22px] leading-[28px] font-semibold text-ink"
                >
                  Editar base
                </h2>
                <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
                  Los cambios valen desde la próxima tanda.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                disabled={isSavingBase}
                onClick={() => setEditingBase(null)}
                className="w-9 h-9 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </header>

            <form
              onSubmit={handleSaveBaseModal}
              className="flex flex-col gap-4"
            >
              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Nombre de la base</span>
                <Field
                  required
                  value={baseName}
                  onChange={(e) => setBaseName(e.target.value)}
                  className="font-normal"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] leading-[18px] font-semibold text-ink">
                  Horario de envío
                </span>
                <div>
                  <SegmentedControl
                    ariaLabel="Horario"
                    options={SCHEDULE_MODE_OPTIONS}
                    value={baseCustom ? "custom" : "global"}
                    onChange={(val) => setBaseCustom(val === "custom")}
                  />
                </div>
              </div>

              <div
                className={cn(
                  "flex flex-col gap-4",
                  !baseCustom && "opacity-55 pointer-events-none"
                )}
              >
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] leading-[18px] font-semibold text-ink">
                    Días
                  </span>
                  <div
                    role="group"
                    aria-label="Días de la base"
                    className="flex flex-wrap gap-1.5"
                  >
                    {DAYS_OF_WEEK.map((d) => {
                      const active = displayedEditDays.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          disabled={!baseCustom}
                          aria-pressed={active}
                          onClick={() =>
                            setBaseDays(toggleDay(baseDays, d.id))
                          }
                          className={cn(
                            "day-chip",
                            active && "day-chip-active"
                          )}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                    <span>Desde (hora Argentina)</span>
                    <Field
                      type="time"
                      disabled={!baseCustom}
                      value={displayedEditStart}
                      onChange={(e) => setBaseStart(e.target.value)}
                      className="font-normal tabular-nums"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                    <span>Hasta (hora Argentina)</span>
                    <Field
                      type="time"
                      disabled={!baseCustom}
                      value={displayedEditEnd}
                      onChange={(e) => setBaseEnd(e.target.value)}
                      className="font-normal tabular-nums"
                    />
                    <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                      {isEditOvernight
                        ? "Pasa la medianoche: es una ventana nocturna."
                        : "Admite horarios nocturnos, por ejemplo 22:00 a 05:00."}
                    </span>
                  </label>
                </div>
              </div>

              <hr className="border-0 border-t border-border" />

              <div className="flex gap-3 items-start">
                <button
                  type="button"
                  role="switch"
                  aria-checked={basePaused}
                  aria-labelledby="sw-base-pause"
                  onClick={() => setBasePaused((prev) => !prev)}
                  className={cn(
                    "toggle-switch mt-0.5",
                    basePaused && "toggle-switch-on"
                  )}
                >
                  <span className="toggle-switch-thumb" />
                </button>
                <div>
                  <div
                    id="sw-base-pause"
                    className="text-[14px] leading-[20px] font-semibold text-ink"
                  >
                    Pausar los envíos de esta base
                  </div>
                  <div className="text-[12px] leading-[16px] text-ink-muted">
                    Los demás mercados siguen enviándose.
                  </div>
                </div>
              </div>

              <footer className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={isSavingBase}
                  onClick={() => setEditingBase(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  type="submit"
                  disabled={isSavingBase}
                >
                  {isSavingBase && (
                    <Loader2
                      className="w-4 h-4 shrink-0 animate-spin"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  {isSavingBase ? "Guardando…" : "Guardar base"}
                </Button>
              </footer>
            </form>
          </>
        )}
      </ModalDialog>

      {/* Modal: Nueva base */}
      <ModalDialog
        isOpen={isNewBaseOpen}
        onClose={() => {
          if (!isCreatingBase) setIsNewBaseOpen(false);
        }}
        disabledClose={isCreatingBase}
        ariaLabelledBy="create-new-base-title"
        maxWidthClassName="max-w-[600px]"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="create-new-base-title"
              className="font-display text-[22px] leading-[28px] font-semibold text-ink"
            >
              Nueva base
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
              Creá una base o mercado y definí si usa el horario general o uno
              propio.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={isCreatingBase}
            onClick={() => setIsNewBaseOpen(false)}
            className="w-9 h-9 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleCreateBase} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Nombre de la base</span>
            <Field
              required
              value={newBaseName}
              onChange={(e) => setNewBaseName(e.target.value)}
              placeholder="Ej. Base Brasil o Base Sudeste Asiático"
              className="font-normal"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>
                Costo anual (USD){" "}
                <span className="font-normal text-ink-muted">(opcional)</span>
              </span>
              <Field
                type="number"
                min={0}
                step="0.01"
                value={newBaseCost}
                onChange={(e) => setNewBaseCost(e.target.value)}
                className="font-normal tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>
                Descripción{" "}
                <span className="font-normal text-ink-muted">(opcional)</span>
              </span>
              <Field
                value={newBaseDesc}
                onChange={(e) => setNewBaseDesc(e.target.value)}
                placeholder="Operadores emisivos…"
                className="font-normal"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-semibold text-ink">
              Horario de envío
            </span>
            <div>
              <SegmentedControl
                ariaLabel="Horario de la nueva base"
                options={SCHEDULE_MODE_OPTIONS}
                value={newBaseCustom ? "custom" : "global"}
                onChange={(val) => setNewBaseCustom(val === "custom")}
              />
            </div>
          </div>

          {newBaseCustom && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] leading-[18px] font-semibold text-ink">
                  Días
                </span>
                <div
                  role="group"
                  aria-label="Días de envío de la nueva base"
                  className="flex flex-wrap gap-1.5"
                >
                  {DAYS_OF_WEEK.map((d) => {
                    const active = newBaseDays.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setNewBaseDays(toggleDay(newBaseDays, d.id))
                        }
                        className={cn(
                          "day-chip",
                          active && "day-chip-active"
                        )}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Desde (hora Argentina)</span>
                  <Field
                    type="time"
                    value={newBaseStart}
                    onChange={(e) => setNewBaseStart(e.target.value)}
                    className="font-normal tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Hasta (hora Argentina)</span>
                  <Field
                    type="time"
                    value={newBaseEnd}
                    onChange={(e) => setNewBaseEnd(e.target.value)}
                    className="font-normal tabular-nums"
                  />
                  <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                    {isNewOvernight
                      ? "Pasa la medianoche: es una ventana nocturna."
                      : "Admite horarios nocturnos, por ejemplo 22:00 a 05:00."}
                  </span>
                </label>
              </div>
            </div>
          )}

          <footer className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={isCreatingBase}
              onClick={() => setIsNewBaseOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={isCreatingBase}
            >
              {isCreatingBase && (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              )}
              {isCreatingBase ? "Creando…" : "Guardar base"}
            </Button>
          </footer>
        </form>
      </ModalDialog>
    </div>
  );
}
