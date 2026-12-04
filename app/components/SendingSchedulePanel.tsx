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
  Select,
} from "@/app/components/ui";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Loader2,
  Plus,
  X,
} from "lucide-react";

export interface SendingSchedulePanelProps {
  warmup: WarmupSettingsSummary;
  sources: SourceWithStats[];
  onRefresh: () => Promise<void>;
  onSourcesUpdated?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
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

export function SendingSchedulePanel({
  warmup,
  sources,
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

  // Estado editable: Agenda general
  const [senderEmail, setSenderEmail] = useState(warmup.sender_email);
  const [replyToEmail, setReplyToEmail] = useState(
    warmup.reply_to_email || ""
  );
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

  // Modal: Editar horario de una base
  const [editingBase, setEditingBase] = useState<SourceWithStats | null>(null);
  const [baseCustom, setBaseCustom] = useState(false);
  const [baseDays, setBaseDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [baseStart, setBaseStart] = useState("09:00");
  const [baseEnd, setBaseEnd] = useState("18:00");
  const [basePaused, setBasePaused] = useState(false);
  const [isSavingBase, setIsSavingBase] = useState(false);

  // Modal: Nueva base
  const [isNewBaseOpen, setIsNewBaseOpen] = useState(false);
  const [newBaseName, setNewBaseName] = useState("");
  const [newBaseDesc, setNewBaseDesc] = useState("");
  const [newBaseCost, setNewBaseCost] = useState("0");
  const [newBaseCustom, setNewBaseCustom] = useState(true);
  const [newBaseDays, setNewBaseDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [newBaseStart, setNewBaseStart] = useState("09:00");
  const [newBaseEnd, setNewBaseEnd] = useState("18:00");
  const [isCreatingBase, setIsCreatingBase] = useState(false);

  // Probar tanda
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [isConfirmRealBatchOpen, setIsConfirmRealBatchOpen] = useState(false);
  const [testSkipDelay, setTestSkipDelay] = useState(false);
  const [batchOutput, setBatchOutput] = useState<{
    dryRun?: boolean;
    argTime?: string;
    message?: string;
    processed?: number;
    skippedByScheduleCount?: number;
    results?: Array<{
      status: string;
      leadEmail: string;
      baseName: string;
      note?: string;
    }>;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedCron, setCopiedCron] = useState(false);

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
    setBaseCustom(Boolean(src.use_custom_schedule));
    setBaseDays(
      Array.isArray(src.active_days) && src.active_days.length > 0
        ? src.active_days
        : [1, 2, 3, 4, 5]
    );
    setBaseStart(src.send_window_start || "09:00");
    setBaseEnd(src.send_window_end || "18:00");
    setBasePaused(Boolean(src.is_sending_paused));
  };

  const handleSaveBaseModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBase) return;
    setIsSavingBase(true);
    setFeedback(null);
    try {
      const res = await updateLeadSourceSchedule(editingBase.id, {
        use_custom_schedule: baseCustom,
        active_days: baseDays,
        send_window_start: baseStart,
        send_window_end: baseEnd,
        is_sending_paused: basePaused,
      });

      if (res.success) {
        setEditingBase(null);
        setFeedback({
          type: "ok",
          text: `Horario de «${editingBase.name}» actualizado.`,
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

  const executeBatch = async (dryRun: boolean) => {
    setIsConfirmRealBatchOpen(false);
    setIsRunningBatch(true);
    setBatchOutput(null);
    setFeedback(null);
    try {
      const res = await triggerOutreachBatchAction({
        dryRun,
        force: false,
        skipDelay: dryRun ? true : testSkipDelay,
      });
      if (res.success) {
        setBatchOutput(res.summary);
        if (!dryRun) {
          await onRefresh();
        }
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo ejecutar la tanda.",
        });
      }
    } finally {
      setIsRunningBatch(false);
    }
  };

  const cronCmd =
    'wget -qO- --header="Authorization: Bearer $CRON_SECRET" "http://127.0.0.1:3000/api/cron/process-cadences"';

  const handleCopyCron = async () => {
    try {
      await navigator.clipboard.writeText(cronCmd);
      setCopiedCron(true);
      setTimeout(() => setCopiedCron(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Aviso fijo de hora Argentina */}
      <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-info-bg text-info-fg text-[14px] leading-[20px]">
        <Clock
          className="w-4 h-4 shrink-0"
          strokeWidth={1.9}
          aria-hidden="true"
        />
        <span>
          Todos los horarios son en hora Argentina (UTC-3). Ahora:{" "}
          {argNowLabel}.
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

      {/* Agenda general */}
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
              Casilla que recibe las respuestas de los leads. Si lo dejás vacío,
              responden directo al remitente (From).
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

      {/* Agenda por base o mercado */}
      <Card as="section" className="p-0 overflow-hidden">
        <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
              Agenda por base o mercado
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Si un mercado necesita otro horario, definilo acá. El resto usa la
              agenda general.
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsNewBaseOpen(true)}
          >
            <Plus
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            Nueva base
          </Button>
        </header>

        <DataTable className="min-w-[820px]">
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
                    : globalDays;
                const effStart = isCustom
                  ? src.send_window_start || "09:00"
                  : globalStart;
                const effEnd = isCustom
                  ? src.send_window_end || "18:00"
                  : globalEnd;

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

      {/* Probar una tanda */}
      <Card
        as="section"
        aria-label="Probar una tanda"
        className="px-6 py-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap gap-4 items-center justify-between">
          <div className="max-w-[620px]">
            <h2 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
              Probar una tanda
            </h2>
            <p className="text-[13px] leading-[18px] text-ink-muted">
              «Simular» muestra qué se enviaría sin mandar nada. «Enviar ahora»
              manda correos reales respetando la ventana horaria y el tope.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={isRunningBatch}
              onClick={() => executeBatch(true)}
            >
              {isRunningBatch && (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              )}
              Simular tanda
            </Button>

            <Button
              variant="secondary"
              disabled={isRunningBatch}
              onClick={() => setIsConfirmRealBatchOpen(true)}
            >
              Enviar tanda ahora
            </Button>
          </div>
        </div>

        {batchOutput && (
          <div className="p-4 rounded-md bg-surface-muted border border-border flex flex-col gap-2 text-[13px] leading-[18px]">
            <div className="flex items-center justify-between gap-2">
              <strong className="font-semibold text-ink">
                Resultado de{" "}
                {batchOutput.dryRun ? "la simulación" : "la tanda enviada"}
                {batchOutput.argTime ? ` (${batchOutput.argTime})` : ""}
              </strong>
              <button
                type="button"
                aria-label="Cerrar resultado"
                onClick={() => setBatchOutput(null)}
                className="w-7 h-7 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            {batchOutput.message && (
              <p className="text-ink-muted">{batchOutput.message}</p>
            )}

            <p className="text-ink-muted tabular-nums">
              Procesados:{" "}
              <strong className="text-ink font-semibold">
                {fmtIntAr(batchOutput.processed ?? 0)}
              </strong>{" "}
              · Omitidos por horario o pausa:{" "}
              <strong className="text-ink font-semibold">
                {fmtIntAr(batchOutput.skippedByScheduleCount ?? 0)}
              </strong>
            </p>

            {Array.isArray(batchOutput.results) &&
              batchOutput.results.length > 0 && (
                <ul className="list-none m-0 pt-2 border-t border-border max-h-40 overflow-y-auto flex flex-col gap-1 text-[12px] leading-[16px]">
                  {batchOutput.results.map((r, idx) => (
                    <li key={idx} className="flex flex-wrap gap-2">
                      <Badge tone="neutral">{r.status}</Badge>
                      <span className="font-semibold text-ink">
                        {r.leadEmail}
                      </span>
                      <span className="text-ink-muted">({r.baseName})</span>
                      {r.note && (
                        <span className="text-ink-muted">— {r.note}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
          </div>
        )}

        <details className="pt-2 border-t border-border text-[12px] leading-[16px] text-ink-muted">
          <summary className="cursor-pointer font-semibold text-ink-muted hover:text-ink select-none">
            Tarea programada del servidor (cada 30 minutos)
          </summary>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 p-3 rounded-md bg-surface-muted border border-border">
            <code className="text-ink break-all">{cronCmd}</code>
            <Button variant="secondary" size="sm" onClick={handleCopyCron}>
              {copiedCron ? (
                <>
                  <Check
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  Copiado
                </>
              ) : (
                <>
                  <Copy
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  Copiar comando
                </>
              )}
            </Button>
          </div>
        </details>
      </Card>

      {/* Modal: Confirmar envío de tanda real */}
      {isConfirmRealBatchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-real-batch-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="confirm-real-batch-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Enviar tanda ahora
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                onClick={() => setIsConfirmRealBatchOpen(false)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[14px] leading-[20px] text-ink-muted">
              Se van a enviar correos reales a los contactos cuyo paso esté
              listo, respetando la ventana horaria y el tope diario.
            </p>

            <label className="flex items-center gap-2.5 text-[13px] leading-[18px] text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={testSkipDelay}
                onChange={(e) => setTestSkipDelay(e.target.checked)}
                className="manual-step-checkbox focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              />
              <span>Omitir la pausa entre correos en esta prueba</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setIsConfirmRealBatchOpen(false)}
              >
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => executeBatch(false)}>
                Enviar correos reales
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Modal: Editar horario de una base */}
      {editingBase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-base-schedule-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-lg rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="edit-base-schedule-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Editar horario · {editingBase.name}
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                disabled={isSavingBase}
                onClick={() => setEditingBase(null)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveBaseModal}
              className="flex flex-col gap-4"
            >
              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Modo de horario</span>
                <Select
                  value={baseCustom ? "custom" : "global"}
                  onChange={(e) => setBaseCustom(e.target.value === "custom")}
                  className="font-normal"
                >
                  <option value="global">Usar agenda general</option>
                  <option value="custom">
                    Horario propio (hora Argentina)
                  </option>
                </Select>
              </label>

              {baseCustom && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[13px] leading-[18px] font-semibold text-ink">
                      Días de envío
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {DAYS_OF_WEEK.map((d) => {
                        const active = baseDays.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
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

                  <div className="grid grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                      <span>Desde (ART)</span>
                      <Field
                        type="time"
                        value={baseStart}
                        onChange={(e) => setBaseStart(e.target.value)}
                        className="font-normal tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                      <span>Hasta (ART)</span>
                      <Field
                        type="time"
                        value={baseEnd}
                        onChange={(e) => setBaseEnd(e.target.value)}
                        className="font-normal tabular-nums"
                      />
                    </label>
                  </div>
                </>
              )}

              <div className="flex gap-3 items-start pt-1">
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
                    Pausar envíos de esta base
                  </div>
                  <div className="text-[12px] leading-[16px] text-ink-muted">
                    Los contactos de esta base esperan hasta que la reanudes.
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  disabled={isSavingBase}
                  onClick={() => setEditingBase(null)}
                >
                  Cancelar
                </Button>
                <Button variant="primary" type="submit" disabled={isSavingBase}>
                  {isSavingBase && (
                    <Loader2
                      className="w-4 h-4 shrink-0 animate-spin"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  {isSavingBase ? "Guardando…" : "Guardar cambios"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal: Nueva base o mercado */}
      {isNewBaseOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-new-base-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-lg rounded-xl shadow-lg p-6 flex flex-col gap-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="create-new-base-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Nueva base o mercado
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                disabled={isCreatingBase}
                onClick={() => setIsNewBaseOpen(false)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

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
                    <span className="font-normal text-ink-muted">
                      (opcional)
                    </span>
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
                    <span className="font-normal text-ink-muted">
                      (opcional)
                    </span>
                  </span>
                  <Field
                    value={newBaseDesc}
                    onChange={(e) => setNewBaseDesc(e.target.value)}
                    placeholder="Operadores emisivos…"
                    className="font-normal"
                  />
                </label>
              </div>

              <div className="flex gap-3 items-start">
                <button
                  type="button"
                  role="switch"
                  aria-checked={newBaseCustom}
                  aria-labelledby="sw-new-base-custom"
                  onClick={() => setNewBaseCustom((prev) => !prev)}
                  className={cn(
                    "toggle-switch mt-0.5",
                    newBaseCustom && "toggle-switch-on"
                  )}
                >
                  <span className="toggle-switch-thumb" />
                </button>
                <div>
                  <div
                    id="sw-new-base-custom"
                    className="text-[14px] leading-[20px] font-semibold text-ink"
                  >
                    Definir horario propio (hora Argentina)
                  </div>
                  <div className="text-[12px] leading-[16px] text-ink-muted">
                    Si lo desactivás, usa la agenda general.
                  </div>
                </div>
              </div>

              {newBaseCustom && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[13px] leading-[18px] font-semibold text-ink">
                      Días de envío
                    </span>
                    <div className="flex flex-wrap gap-1.5">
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

                  <div className="grid grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                      <span>Desde (ART)</span>
                      <Field
                        type="time"
                        value={newBaseStart}
                        onChange={(e) => setNewBaseStart(e.target.value)}
                        className="font-normal tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                      <span>Hasta (ART)</span>
                      <Field
                        type="time"
                        value={newBaseEnd}
                        onChange={(e) => setNewBaseEnd(e.target.value)}
                        className="font-normal tabular-nums"
                      />
                    </label>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  disabled={isCreatingBase}
                  onClick={() => setIsNewBaseOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="primary"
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
                  {isCreatingBase ? "Creando…" : "Crear base"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
