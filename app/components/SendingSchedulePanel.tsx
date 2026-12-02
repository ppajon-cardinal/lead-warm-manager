"use client";

import React, { useEffect, useState } from "react";
import {
  Clock,
  Calendar,
  Play,
  FlaskConical,
  Save,
  Plus,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Pause,
  Copy,
  Check,
  Globe2,
  X,
} from "lucide-react";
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

interface SendingSchedulePanelProps {
  warmup: WarmupSettingsSummary;
  sources: SourceWithStats[];
  onRefresh: () => Promise<void>;
  onSourcesUpdated?: () => void;
}

const DAYS_OF_WEEK = [
  { id: 1, short: "Lun", letter: "L" },
  { id: 2, short: "Mar", letter: "M" },
  { id: 3, short: "Mié", letter: "X" },
  { id: 4, short: "Jue", letter: "J" },
  { id: 5, short: "Vie", letter: "V" },
  { id: 6, short: "Sáb", letter: "S" },
  { id: 7, short: "Dom", letter: "D" },
];

function toggleDay(days: number[], dayId: number): number[] {
  if (days.includes(dayId)) {
    const next = days.filter((d) => d !== dayId);
    return next.length > 0 ? next : days;
  }
  return [...days, dayId].sort((a, b) => a - b);
}

export function SendingSchedulePanel({
  warmup,
  sources,
  onRefresh,
  onSourcesUpdated,
}: SendingSchedulePanelProps) {
  const [argClock, setArgClock] = useState(() => getArgentinaNowParts());

  useEffect(() => {
    const timer = setInterval(() => {
      setArgClock(getArgentinaNowParts());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Estado editable global
  const [senderEmail, setSenderEmail] = useState(warmup.sender_email);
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
  const [includeUnsubscribe, setIncludeUnsubscribe] = useState(warmup.include_unsubscribe_footer);
  const [isSavingGlobal, setIsSavingGlobal] = useState(false);
  const [testSkipDelay, setTestSkipDelay] = useState(false);

  // Estado editable por base
  const [baseDrafts, setBaseDrafts] = useState<
    Record<
      string,
      {
        use_custom_schedule: boolean;
        active_days: number[];
        send_window_start: string;
        send_window_end: string;
        is_sending_paused: boolean;
      }
    >
  >({});
  const [savingBaseId, setSavingBaseId] = useState<string | null>(null);

  // Nueva Base Modal
  const [isNewBaseOpen, setIsNewBaseOpen] = useState(false);
  const [newBaseName, setNewBaseName] = useState("");
  const [newBaseDesc, setNewBaseDesc] = useState("");
  const [newBaseCost, setNewBaseCost] = useState("0");
  const [newBaseCustom, setNewBaseCustom] = useState(true);
  const [newBaseDays, setNewBaseDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [newBaseStart, setNewBaseStart] = useState("09:00");
  const [newBaseEnd, setNewBaseEnd] = useState("18:00");
  const [isCreatingBase, setIsCreatingBase] = useState(false);

  // Prueba / ejecución manual
  const [isRunningBatch, setIsRunningBatch] = useState(false);
  const [batchOutput, setBatchOutput] = useState<any>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedCron, setCopiedCron] = useState(false);

  useEffect(() => {
    setSenderEmail(warmup.sender_email);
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

  useEffect(() => {
    const nextDrafts: typeof baseDrafts = {};
    for (const s of sources) {
      nextDrafts[s.id] = {
        use_custom_schedule: Boolean(s.use_custom_schedule),
        active_days:
          Array.isArray(s.active_days) && s.active_days.length > 0
            ? s.active_days
            : [1, 2, 3, 4, 5],
        send_window_start: s.send_window_start || "09:00",
        send_window_end: s.send_window_end || "18:00",
        is_sending_paused: Boolean(s.is_sending_paused),
      };
    }
    setBaseDrafts(nextDrafts);
  }, [sources]);

  const handleSaveGlobal = async () => {
    setIsSavingGlobal(true);
    setFeedback(null);
    const res = await updateWarmupControls({
      senderEmail,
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
    setIsSavingGlobal(false);
    if (res.success) {
      setFeedback({
        type: "ok",
        text: "Agenda global y parámetros de calentamiento guardados (hora Argentina).",
      });
      await onRefresh();
    } else {
      setFeedback({ type: "err", text: res.error || "Error al guardar." });
    }
  };

  const handleSaveBase = async (sourceId: string) => {
    const draft = baseDrafts[sourceId];
    if (!draft) return;
    setSavingBaseId(sourceId);
    setFeedback(null);
    const res = await updateLeadSourceSchedule(sourceId, draft);
    setSavingBaseId(null);
    if (res.success) {
      setFeedback({ type: "ok", text: "Horario de base actualizado." });
      await onRefresh();
      onSourcesUpdated?.();
    } else {
      setFeedback({ type: "err", text: res.error || "Error al actualizar base." });
    }
  };

  const handleToggleBasePause = async (sourceId: string) => {
    const draft = baseDrafts[sourceId];
    if (!draft) return;
    const nextPaused = !draft.is_sending_paused;
    setBaseDrafts((prev) => ({
      ...prev,
      [sourceId]: { ...draft, is_sending_paused: nextPaused },
    }));
    setSavingBaseId(sourceId);
    const res = await updateLeadSourceSchedule(sourceId, {
      is_sending_paused: nextPaused,
    });
    setSavingBaseId(null);
    if (res.success) {
      await onRefresh();
      onSourcesUpdated?.();
    }
  };

  const handleCreateBase = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingBase(true);
    setFeedback(null);
    const res = await createLeadSource({
      name: newBaseName,
      description: newBaseDesc,
      annual_cost_usd: Number(newBaseCost) || 0,
      use_custom_schedule: newBaseCustom,
      active_days: newBaseDays,
      send_window_start: newBaseStart,
      send_window_end: newBaseEnd,
    });
    setIsCreatingBase(false);
    if (res.success) {
      setIsNewBaseOpen(false);
      setNewBaseName("");
      setNewBaseDesc("");
      setNewBaseCost("0");
      setFeedback({ type: "ok", text: `Base "${res.data?.name}" creada.` });
      await onRefresh();
      onSourcesUpdated?.();
    } else {
      setFeedback({ type: "err", text: res.error || "No se pudo crear la base." });
    }
  };

  const handleRunBatch = async (dryRun: boolean, force: boolean) => {
    if (
      !dryRun &&
      !confirm(
        "¿Confirmás ejecutar una tanda real ahora? Se enviarán correos reales según la ventana horaria y cuota."
      )
    ) {
      return;
    }
    setIsRunningBatch(true);
    setBatchOutput(null);
    const res = await triggerOutreachBatchAction({
      dryRun,
      force,
      skipDelay: dryRun ? true : testSkipDelay,
    });
    setIsRunningBatch(false);
    if (res.success) {
      setBatchOutput(res.summary);
      if (!dryRun) await onRefresh();
    } else {
      setFeedback({ type: "err", text: res.error || "Error al ejecutar tanda." });
    }
  };

  const cronCmd =
    'wget -qO- --header="Authorization: Bearer $CRON_SECRET" "http://127.0.0.1:3000/api/cron/process-cadences"';

  const handleCopyCron = () => {
    navigator.clipboard.writeText(cronCmd);
    setCopiedCron(true);
    setTimeout(() => setCopiedCron(false), 2000);
  };

  const globalWindowCheck = isWithinArgentinaSchedule({
    active_days: globalDays,
    send_window_start: globalStart,
    send_window_end: globalEnd,
  });

  return (
    <div className="space-y-4">
      {/* Reloj Argentina + Acciones Rápidas */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-indigo-600 p-2 text-white">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                Hora actual Argentina (UTC-3): {argClock.dateTimeStr}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                  warmup.is_paused
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : globalWindowCheck.allowed
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                {warmup.is_paused
                  ? "Pausado Global"
                  : globalWindowCheck.allowed
                    ? "Ventana Global Abierta"
                    : "Ventana Global Cerrada"}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Todas las ventanas horarias se configuran en <strong>hora Argentina</strong>. Si cargás un horario nocturno (ej. <code>22:00</code> a <code>05:00</code>), el sistema cruza la medianoche automáticamente (ideal para Asia/Oceanía).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={testSkipDelay}
              onChange={(e) => setTestSkipDelay(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Sin espera entre mails (prueba rápida)</span>
          </label>

          <button
            disabled={isRunningBatch}
            onClick={() => handleRunBatch(true, false)}
            className="flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white hover:bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 cursor-pointer disabled:opacity-50"
          >
            {isRunningBatch ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FlaskConical className="h-3.5 w-3.5" />
            )}
            <span>Simular Tanda (Dry Run)</span>
          </button>

          <button
            disabled={isRunningBatch}
            onClick={() => handleRunBatch(false, false)}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Ejecutar Tanda Ahora</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 flex items-center justify-between text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {batchOutput && (
        <div className="rounded-xl border border-slate-200 bg-slate-900 text-slate-100 p-4 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-indigo-300">
              Resultado de ejecución ({batchOutput.dryRun ? "SIMULACIÓN" : "REAL"}) — {batchOutput.argTime}
            </span>
            <button
              onClick={() => setBatchOutput(null)}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {batchOutput.message && <p className="text-slate-300">{batchOutput.message}</p>}
          <p className="text-slate-400">
            Procesados: <strong className="text-white">{batchOutput.processed ?? 0}</strong> ·
            Omitidos por ventana horaria/pausa de base:{" "}
            <strong className="text-white">{batchOutput.skippedByScheduleCount ?? 0}</strong>
          </p>
          {Array.isArray(batchOutput.results) && batchOutput.results.length > 0 && (
            <div className="max-h-40 overflow-y-auto space-y-1 pt-1 border-t border-slate-800 font-mono text-[11px]">
              {batchOutput.results.map((r: any, idx: number) => (
                <div key={idx} className="flex flex-wrap gap-2">
                  <span className="text-emerald-400">[{r.status}]</span>
                  <span>{r.leadEmail}</span>
                  <span className="text-slate-400">({r.baseName})</span>
                  {r.note && <span className="text-slate-500">— {r.note}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Configuración Global */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="h-4 w-4 text-indigo-600" />
              Agenda Global por Defecto & Parámetros de Warmup (Hora Argentina)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Aplica a todos los contactos cuya base use &quot;Horario Global&quot; o no tenga base asignada.
            </p>
          </div>
          <button
            disabled={isSavingGlobal}
            onClick={handleSaveGlobal}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            {isSavingGlobal ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>Guardar Agenda Global</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Remitente, Días y Horarios */}
          <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Remitente Resend (From — debe usar dominio verificado)
              </label>
              <input
                type="text"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder='Santiago <santiago@tripssouthamerica.com>'
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Días hábiles de envío (ART)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {DAYS_OF_WEEK.map((d) => {
                  const active = globalDays.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setGlobalDays(toggleDay(globalDays, d.id))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        active
                          ? "bg-indigo-600 text-white border-indigo-600"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ventana desde (ART)
                </label>
                <input
                  type="time"
                  value={globalStart}
                  onChange={(e) => setGlobalStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ventana hasta (ART)
                </label>
                <input
                  type="time"
                  value={globalEnd}
                  onChange={(e) => setGlobalEnd(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Tandas, Límites y Delays */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tope diario (1–30)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Emails por tanda
              </label>
              <input
                type="number"
                min={1}
                max={15}
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Intervalo tandas (min)
              </label>
              <input
                type="number"
                min={5}
                max={480}
                value={minInterval}
                onChange={(e) => setMinInterval(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Delay mín (seg)
              </label>
              <input
                type="number"
                min={10}
                max={300}
                value={minDelay}
                onChange={(e) => setMinDelay(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Delay máx (seg)
              </label>
              <input
                type="number"
                min={15}
                max={600}
                value={maxDelay}
                onChange={(e) => setMaxDelay(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Circuit Breaker (% reb)
              </label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={10}
                value={maxBounce}
                onChange={(e) => setMaxBounce(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
              />
            </div>

            <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200/80 space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendPlainText}
                  onChange={(e) => setSendPlainText(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>
                  Enviar en <strong>Texto Plano 1 a 1</strong> (sin HTML ni imágenes — máxima llegada a bandeja Principal)
                </span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUnsubscribe}
                  onChange={(e) => setIncludeUnsubscribe(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>
                  Agregar cabecera/pie <code>List-Unsubscribe</code> (desactivado = conversación humana 1 a 1)
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Horarios por Base */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-indigo-600" />
              Agenda por Base / Mercado (Hora Argentina)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Definí ventanas horarias distintas por base (ej. Brasil 09:00–17:00 ART, Sudeste Asiático 22:00–05:00 ART).
            </p>
          </div>
          <button
            onClick={() => setIsNewBaseOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nueva Base / Mercado</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-semibold">
              <tr>
                <th className="px-4 py-2.5">Base / Fuente</th>
                <th className="px-4 py-2.5">Modo Horario</th>
                <th className="px-4 py-2.5">Días (ART)</th>
                <th className="px-4 py-2.5">Ventana (ART)</th>
                <th className="px-4 py-2.5">Estado Ahora</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sources.map((src) => {
                const draft = baseDrafts[src.id];
                if (!draft) return null;

                const effectiveConfig = draft.use_custom_schedule
                  ? {
                      active_days: draft.active_days,
                      send_window_start: draft.send_window_start,
                      send_window_end: draft.send_window_end,
                    }
                  : {
                      active_days: globalDays,
                      send_window_start: globalStart,
                      send_window_end: globalEnd,
                    };

                const windowCheck = isWithinArgentinaSchedule(effectiveConfig);
                const isSavingThis = savingBaseId === src.id;

                return (
                  <tr key={src.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{src.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {src.totalLeads} leads · {src.inSequenceLeads} en secuencia
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <select
                        value={draft.use_custom_schedule ? "custom" : "global"}
                        onChange={(e) =>
                          setBaseDrafts((prev) => ({
                            ...prev,
                            [src.id]: {
                              ...draft,
                              use_custom_schedule: e.target.value === "custom",
                            },
                          }))
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 cursor-pointer"
                      >
                        <option value="global">Usar Horario Global</option>
                        <option value="custom">Horario Propio (ART)</option>
                      </select>
                    </td>

                    <td className="px-4 py-3">
                      {draft.use_custom_schedule ? (
                        <div className="flex gap-1">
                          {DAYS_OF_WEEK.map((d) => {
                            const active = draft.active_days.includes(d.id);
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() =>
                                  setBaseDrafts((prev) => ({
                                    ...prev,
                                    [src.id]: {
                                      ...draft,
                                      active_days: toggleDay(draft.active_days, d.id),
                                    },
                                  }))
                                }
                                title={d.short}
                                className={`w-6 h-6 rounded text-[10px] font-bold border cursor-pointer ${
                                  active
                                    ? "bg-indigo-600 text-white border-indigo-600"
                                    : "bg-white text-slate-500 border-slate-200"
                                }`}
                              >
                                {d.letter}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Hereda global</span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {draft.use_custom_schedule ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="time"
                            value={draft.send_window_start}
                            onChange={(e) =>
                              setBaseDrafts((prev) => ({
                                ...prev,
                                [src.id]: {
                                  ...draft,
                                  send_window_start: e.target.value,
                                },
                              }))
                            }
                            className="rounded border border-slate-200 px-1.5 py-1 text-[11px] font-semibold text-slate-800"
                          />
                          <span className="text-slate-400">–</span>
                          <input
                            type="time"
                            value={draft.send_window_end}
                            onChange={(e) =>
                              setBaseDrafts((prev) => ({
                                ...prev,
                                [src.id]: {
                                  ...draft,
                                  send_window_end: e.target.value,
                                },
                              }))
                            }
                            className="rounded border border-slate-200 px-1.5 py-1 text-[11px] font-semibold text-slate-800"
                          />
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-mono">
                          {globalStart}–{globalEnd} ART
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {draft.is_sending_paused ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          Pausada
                        </span>
                      ) : windowCheck.allowed ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          En ventana
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          Fuera de hora
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          disabled={isSavingThis}
                          onClick={() => handleToggleBasePause(src.id)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer flex items-center gap-1 ${
                            draft.is_sending_paused
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {draft.is_sending_paused ? (
                            <>
                              <Play className="h-3 w-3" /> Reanudar
                            </>
                          ) : (
                            <>
                              <Pause className="h-3 w-3" /> Pausar
                            </>
                          )}
                        </button>

                        <button
                          disabled={isSavingThis}
                          onClick={() => handleSaveBase(src.id)}
                          className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                        >
                          {isSavingThis ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Save className="h-3 w-3" />
                          )}
                          <span>Guardar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latido único para Coolify */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            Configuración única en Coolify (Latido cada 30 min: <code>*/30 * * * *</code>)
          </span>
          <button
            onClick={handleCopyCron}
            className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {copiedCron ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            <span>{copiedCron ? "Copiado" : "Copiar comando"}</span>
          </button>
        </div>
        <pre className="rounded-lg bg-slate-900 text-slate-200 p-2.5 text-[11px] overflow-x-auto font-mono">
          {cronCmd}
        </pre>
        <p className="text-[11px] text-slate-500">
          Una vez dejado este latido en Coolify (Timeout: <code>600</code> s), todos los horarios por base, días y tamaños de tanda se controlan desde esta pantalla sin volver a tocar Coolify.
        </p>
      </div>

      {/* Modal Nueva Base */}
      {isNewBaseOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-indigo-600" />
                Nueva Base / Mercado de Contactos
              </h3>
              <button
                onClick={() => setIsNewBaseOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBase} className="space-y-3.5 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre de la base / mercado
                </label>
                <input
                  type="text"
                  required
                  value={newBaseName}
                  onChange={(e) => setNewBaseName(e.target.value)}
                  placeholder="Ej. Base Sudeste Asiático / Base Brasil"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Costo anual USD (ROI)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={newBaseCost}
                    onChange={(e) => setNewBaseCost(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Descripción (opcional)
                  </label>
                  <input
                    type="text"
                    value={newBaseDesc}
                    onChange={(e) => setNewBaseDesc(e.target.value)}
                    placeholder="Agencias outbound..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newBaseCustom}
                  onChange={(e) => setNewBaseCustom(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Definir horario propio en hora Argentina (ART)</span>
              </label>

              {newBaseCustom && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex flex-wrap gap-1">
                    {DAYS_OF_WEEK.map((d) => {
                      const active = newBaseDays.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setNewBaseDays(toggleDay(newBaseDays, d.id))}
                          className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                            active
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-white text-slate-600 border-slate-200"
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Desde (ART)
                      </label>
                      <input
                        type="time"
                        value={newBaseStart}
                        onChange={(e) => setNewBaseStart(e.target.value)}
                        className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Hasta (ART)
                      </label>
                      <input
                        type="time"
                        value={newBaseEnd}
                        onChange={(e) => setNewBaseEnd(e.target.value)}
                        className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewBaseOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreatingBase}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isCreatingBase && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Crear Base</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
