"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  getAnalyticsDashboard,
  syncImapNowAction,
  updateWarmupControls,
  type AnalyticsDashboardData,
} from "@/app/actions/analytics";
import { SendingSchedulePanel } from "@/app/components/SendingSchedulePanel";
import { type Cadence, type Lead } from "@/types/database";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  GlassPanel,
  ModalDialog,
  ProgressBar,
} from "@/app/components/ui";
import {
  AlertTriangle,
  Check,
  Loader2,
  Pause,
  Play,
  Send,
  X,
} from "lucide-react";

export type EnviosSubTab = "health" | "schedule" | "bases" | "tests";

export interface EnviosViewProps {
  quota?: {
    emailsSentToday: number;
    dailyLimit: number;
  };
  leads?: Lead[];
  cadences?: Cadence[];
  onSourcesUpdated?: () => void;
  onOpenReplies?: () => void;
  onOpenConversation?: (leadId: string) => void;
  initialSubTab?: EnviosSubTab;
  initialData?: AnalyticsDashboardData | null;
}

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function fmtPctAr(val: number): string {
  return `${Number(val).toLocaleString("es-AR", {
    maximumFractionDigits: 1,
  })} %`;
}

function formatRelativeAr(iso: string | null | undefined): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const diffMs = Date.now() - dt.getTime();
  const diffMins = Math.max(0, Math.round(diffMs / 60000));
  if (diffMins < 1) return "Hace instantes";
  if (diffMins < 60) return `Hace ${fmtIntAr(diffMins)} min`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) return `Hace ${fmtIntAr(diffHours)} h`;
  if (diffHours < 48) return "Ayer";
  return dt.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
  });
}

function getNextBatchCaption(
  isPaused: boolean,
  lastBatchRunAt: string | null,
  minIntervalMinutes: number
): string {
  if (isPaused) {
    return "Envíos detenidos hasta reanudar";
  }
  if (lastBatchRunAt) {
    const lastMs = new Date(lastBatchRunAt).getTime();
    if (!Number.isNaN(lastMs)) {
      const nextMs = lastMs + Math.max(1, minIntervalMinutes) * 60000;
      if (nextMs > Date.now()) {
        const nextTime = new Date(nextMs).toLocaleTimeString("es-AR", {
          timeZone: "America/Argentina/Buenos_Aires",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        return `Próxima tanda a las ${nextTime}`;
      }
    }
  }
  return `Tandas cada ${fmtIntAr(minIntervalMinutes)} min en horario activo`;
}

export function EnviosView({
  quota,
  leads = [],
  cadences = [],
  onSourcesUpdated,
  onOpenReplies,
  onOpenConversation,
  initialSubTab = "health",
  initialData = null,
}: EnviosViewProps) {
  const [subTab, setSubTab] = useState<EnviosSubTab>(initialSubTab);
  const [data, setData] = useState<AnalyticsDashboardData | null>(initialData);
  const [isLoading, setIsLoading] = useState(!initialData);

  // Salud actions
  const [isUpdatingPause, setIsUpdatingPause] = useState(false);
  const [isSyncingImap, setIsSyncingImap] = useState(false);
  const [imapFeedback, setImapFeedback] = useState<{
    tone: "info" | "warn";
    text: string;
  } | null>(null);
  const [showAllFailures, setShowAllFailures] = useState(false);

  // Dirty guard when leaving Horarios tab
  const [isScheduleDirty, setIsScheduleDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<EnviosSubTab | null>(null);

  const loadDashboard = useCallback(async () => {
    if (initialData) return;
    setIsLoading(true);
    try {
      const res = await getAnalyticsDashboard();
      setData(res);
    } finally {
      setIsLoading(false);
    }
  }, [initialData]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRequestTab = (next: EnviosSubTab) => {
    if (next === subTab) return;
    if (subTab === "schedule" && isScheduleDirty) {
      setPendingTab(next);
      return;
    }
    setSubTab(next);
  };

  const handleTogglePause = async () => {
    if (!data) return;
    setIsUpdatingPause(true);
    try {
      await updateWarmupControls({ isPaused: !data.warmup.is_paused });
      await loadDashboard();
      onSourcesUpdated?.();
    } finally {
      setIsUpdatingPause(false);
    }
  };

  const handleSyncImap = async () => {
    setIsSyncingImap(true);
    setImapFeedback(null);
    try {
      const res = await syncImapNowAction();
      if (!res.configured) {
        setImapFeedback({
          tone: "warn",
          text: "Faltan las variables IMAP_HOST, IMAP_USER e IMAP_PASSWORD en el servidor.",
        });
      } else if (!res.ok) {
        setImapFeedback({
          tone: "warn",
          text: res.error || "No se pudo revisar la casilla en este momento.",
        });
      } else {
        setImapFeedback({
          tone: "info",
          text: `Se revisaron ${fmtIntAr(res.checkedCount)} mensajes (${fmtIntAr(
            res.humanReplies
          )} respuestas humanas, ${fmtIntAr(
            res.oooReplies
          )} fuera de oficina, ${fmtIntAr(res.bounces)} rebotes).`,
        });
      }
      await loadDashboard();
      if (
        res.ok &&
        (res.humanReplies > 0 || res.oooReplies > 0 || res.bounces > 0)
      ) {
        onSourcesUpdated?.();
      }
    } finally {
      setIsSyncingImap(false);
    }
  };

  const sentToday = quota?.emailsSentToday ?? 0;
  const dailyLimit =
    quota?.dailyLimit ?? data?.warmup.current_daily_limit ?? 30;

  const bounceDanger = data
    ? data.deliverability.bounceRatePct >= data.warmup.max_bounce_rate_pct
    : false;
  const bounceWarn =
    data && !bounceDanger
      ? data.deliverability.bounceRatePct >=
        data.warmup.max_bounce_rate_pct * 0.65
      : false;

  const visibleFailures = data
    ? showAllFailures
      ? data.recentFailures
      : data.recentFailures.slice(0, 4)
    : [];

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5 max-w-[720px]">
          <div className="type-overline text-ink-subtle">Automatización</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Envíos
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Si los correos salen bien, a qué hora y con qué límites.
          </p>
        </div>

        <nav aria-label="Secciones" className="page-tabs">
          <button
            type="button"
            aria-current={subTab === "health" ? "page" : undefined}
            onClick={() => handleRequestTab("health")}
            className={cn(
              "page-tab",
              subTab === "health" && "page-tab-active"
            )}
          >
            Salud
          </button>
          <button
            type="button"
            aria-current={subTab === "schedule" ? "page" : undefined}
            onClick={() => handleRequestTab("schedule")}
            className={cn(
              "page-tab",
              subTab === "schedule" && "page-tab-active"
            )}
          >
            Horarios
          </button>
          <button
            type="button"
            aria-current={subTab === "bases" ? "page" : undefined}
            onClick={() => handleRequestTab("bases")}
            className={cn(
              "page-tab",
              subTab === "bases" && "page-tab-active"
            )}
          >
            Bases y mercados
          </button>
          <button
            type="button"
            aria-current={subTab === "tests" ? "page" : undefined}
            onClick={() => handleRequestTab("tests")}
            className={cn(
              "page-tab",
              subTab === "tests" && "page-tab-active"
            )}
          >
            Pruebas
          </button>
        </nav>
      </header>

      {isLoading || !data ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[13px] leading-[18px] text-ink-muted">
          <Loader2
            className="w-4 h-4 animate-spin text-brand-ink"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>Consultando estado de envíos y casilla…</span>
        </div>
      ) : subTab !== "health" ? (
        <SendingSchedulePanel
          mode={subTab}
          warmup={data.warmup}
          sources={data.sources}
          leads={leads}
          cadences={cadences}
          onRefresh={loadDashboard}
          onSourcesUpdated={onSourcesUpdated}
          onDirtyChange={setIsScheduleDirty}
        />
      ) : (
        <>
          {/* Tarjeta de estado de los envíos */}
          <Card
            as="section"
            aria-label="Estado de los envíos"
            className="px-6 py-5 flex flex-wrap gap-6 items-center justify-between"
          >
            <div className="flex gap-4 items-center min-w-0">
              <span
                className={cn(
                  "w-12 h-12 rounded-full inline-flex items-center justify-center shrink-0",
                  data.warmup.is_paused
                    ? "bg-surface-muted text-ink-muted border border-border-strong"
                    : "bg-brand text-on-brand border border-olive"
                )}
              >
                {data.warmup.is_paused ? (
                  <Pause
                    className="w-5 h-5"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                ) : (
                  <Send
                    className="w-5 h-5"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                )}
              </span>

              <div className="min-w-0">
                <div className="flex flex-wrap gap-2.5 items-center">
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                    {data.warmup.is_paused
                      ? "Envíos en pausa"
                      : "Envíos activos"}
                  </h2>
                  {data.warmup.is_paused ? (
                    <Badge tone="warning">Pausados</Badge>
                  ) : bounceDanger ? (
                    <Badge tone="danger">
                      <AlertTriangle
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                      Rebotes sobre el límite
                    </Badge>
                  ) : (
                    <Badge tone="success">
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      Funcionando
                    </Badge>
                  )}
                </div>

                <p className="text-[14px] leading-[20px] text-ink-muted mt-0.5 break-words">
                  Remitente (From):{" "}
                  <strong className="text-ink font-semibold">
                    {data.warmup.sender_email}
                  </strong>
                  {" · "}Responder a (Reply-To):{" "}
                  <strong className="text-ink font-semibold">
                    {data.warmup.reply_to_email?.trim()
                      ? data.warmup.reply_to_email.trim()
                      : "igual al remitente"}
                  </strong>
                  {" · "}hoy se enviaron{" "}
                  <strong className="tabular-nums text-ink font-semibold">
                    {fmtIntAr(sentToday)} de {fmtIntAr(dailyLimit)}
                  </strong>{" "}
                  correos del tope diario
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 items-center">
              <div className="w-[220px]">
                <ProgressBar
                  value={sentToday}
                  max={Math.max(1, dailyLimit)}
                  label="Envíos de hoy contra el tope diario"
                  tone="olive"
                  className="h-[8px]"
                />
                <div className="text-[12px] leading-[16px] text-ink-muted mt-1">
                  {getNextBatchCaption(
                    data.warmup.is_paused,
                    data.warmup.last_batch_run_at,
                    data.warmup.min_interval_minutes
                  )}
                </div>
              </div>

              <Button
                variant={data.warmup.is_paused ? "primary" : "secondary"}
                size="lg"
                disabled={isUpdatingPause}
                onClick={handleTogglePause}
              >
                {isUpdatingPause ? (
                  <Loader2
                    className="w-4 h-4 shrink-0 animate-spin"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                ) : data.warmup.is_paused ? (
                  <Play
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                ) : (
                  <Pause
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                )}
                {data.warmup.is_paused ? "Reanudar envíos" : "Pausar envíos"}
              </Button>
            </div>
          </Card>

          {/* Cinco indicadores en GlassPanel */}
          <section aria-label="Métricas" className="kpi-grid">
            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Enviados
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtIntAr(data.deliverability.totalSent)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                {data.deliverability.failed > 0
                  ? `${fmtIntAr(data.deliverability.failed)} con error de envío`
                  : "Correos enviados en total"}
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Entregados
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtPctAr(data.deliverability.deliveryRatePct)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                {fmtIntAr(data.deliverability.delivered)}{" "}
                {data.deliverability.delivered === 1 ? "correo" : "correos"}
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Aperturas
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtPctAr(data.deliverability.openRatePct)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                Orientativo, no siempre se registra
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Clics
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtPctAr(data.deliverability.clickRatePct)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                {fmtIntAr(data.deliverability.clicked)}{" "}
                {data.deliverability.clicked === 1 ? "clic" : "clics"}
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] leading-[18px] font-semibold text-ink">
                  Rebotes
                </span>
                {bounceDanger && <Badge tone="danger">Crítico</Badge>}
                {bounceWarn && <Badge tone="warning">Atención</Badge>}
              </div>
              <div
                className={cn(
                  "font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em]",
                  bounceDanger
                    ? "text-danger-fg"
                    : bounceWarn
                      ? "text-warning-fg"
                      : "text-ink"
                )}
              >
                {fmtPctAr(data.deliverability.bounceRatePct)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                Límite configurado: {fmtPctAr(data.warmup.max_bounce_rate_pct)}
              </div>
            </GlassPanel>
          </section>

          {/* Dos tarjetas sólidas abajo: Envíos con error y Casilla de respuestas */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            {/* Envíos con error */}
            <Card as="section" className="p-0 overflow-hidden">
              <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
                <div className="flex-1 min-w-[220px]">
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                    Envíos con error
                  </h2>
                  <p className="text-[14px] leading-[20px] text-ink-muted">
                    Revisá estos correos: no llegaron.
                  </p>
                </div>

                {data.recentFailures.length > 4 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllFailures((prev) => !prev)}
                  >
                    {showAllFailures
                      ? "Mostrar menos"
                      : `Ver los ${fmtIntAr(data.recentFailures.length)} errores`}
                  </Button>
                )}
              </header>

              {data.recentFailures.length === 0 ? (
                <div className="px-6 pb-6 pt-2 text-[13px] leading-[18px] text-ink-muted flex items-center gap-2">
                  <Check
                    className="w-4 h-4 shrink-0 text-success-fg"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>No se registraron envíos con error recientemente.</span>
                </div>
              ) : (
                <ul className="list-none m-0 px-6 pb-3">
                  {visibleFailures.map((f) => (
                    <li
                      key={f.id}
                      className="flex justify-between gap-3 py-3 border-t border-border"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-ink break-all">
                          {f.lead_email}
                        </div>
                        {f.subject && (
                          <div className="text-[13px] leading-[18px] text-ink-muted truncate">
                            {f.subject}
                          </div>
                        )}
                        <div className="text-[13px] leading-[18px] text-danger-fg mt-0.5 break-words">
                          {f.error_message || "No se pudo entregar el mensaje"}
                        </div>
                      </div>
                      <span className="text-[12px] leading-[16px] text-ink-muted whitespace-nowrap shrink-0">
                        {formatRelativeAr(f.sent_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Casilla de respuestas (IMAP) */}
            <Card as="section" className="p-0 overflow-hidden">
              <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
                <div className="flex-1 min-w-[220px]">
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                    Casilla de respuestas
                  </h2>
                  <p className="text-[14px] leading-[20px] text-ink-muted">
                    Revisamos la casilla para detectar respuestas, fuera de
                    oficina y rebotes.
                  </p>
                </div>

                {onOpenReplies && (
                  <Button variant="ghost" size="sm" onClick={onOpenReplies}>
                    Abrir Respuestas
                  </Button>
                )}
              </header>

              <div className="px-6 pb-4 flex flex-col gap-4">
                {data.imap.configured ? (
                  <div className="flex flex-wrap gap-3 items-center justify-between">
                    <div className="flex flex-wrap gap-2.5 items-center">
                      {data.imap.lastStatus === "error" ? (
                        <Badge tone="danger">
                          <AlertTriangle
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                          Error de conexión
                        </Badge>
                      ) : (
                        <Badge tone="success">
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          Conectada
                        </Badge>
                      )}

                      <span className="text-[13px] leading-[18px] text-ink-muted">
                        {data.imap.accountEmail
                          ? `${data.imap.accountEmail} · `
                          : ""}
                        {data.imap.lastCheckedAt
                          ? `Última revisión ${formatRelativeAr(
                              data.imap.lastCheckedAt
                            ).toLowerCase()}`
                          : "Casilla activa"}
                        {" · "}
                        <span className="tabular-nums">
                          {fmtIntAr(data.imap.processedCount)}
                        </span>{" "}
                        correos procesados
                      </span>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isSyncingImap}
                      onClick={handleSyncImap}
                    >
                      {isSyncingImap && (
                        <Loader2
                          className="w-3.5 h-3.5 shrink-0 animate-spin"
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                      )}
                      {isSyncingImap ? "Revisando…" : "Revisar casilla ahora"}
                    </Button>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-md bg-warning-bg text-warning-fg text-[13px] leading-[18px] flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-4 h-4 shrink-0 mt-0.5"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <div>
                      <strong className="font-semibold block">
                        Casilla aún no configurada
                      </strong>
                      <span>
                        Faltan las variables <code>IMAP_HOST</code>,{" "}
                        <code>IMAP_USER</code> e <code>IMAP_PASSWORD</code> en
                        el servidor para detectar respuestas y fuera de oficina
                        automáticamente.
                      </span>
                    </div>
                  </div>
                )}

                {data.imap.lastStatus === "error" && data.imap.lastError && (
                  <div className="p-3 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px]">
                    {data.imap.lastError}
                  </div>
                )}

                {imapFeedback && (
                  <div
                    role="status"
                    className={cn(
                      "p-3 rounded-sm text-[13px] leading-[18px]",
                      imapFeedback.tone === "warn"
                        ? "bg-warning-bg text-warning-fg"
                        : "bg-info-bg text-info-fg"
                    )}
                  >
                    {imapFeedback.text}
                  </div>
                )}

                {data.recentReplies.length === 0 ? (
                  <p className="py-3 border-t border-border text-[13px] leading-[18px] text-ink-muted">
                    Todavía no se detectaron respuestas entrantes.
                  </p>
                ) : (
                  <ul className="list-none m-0 p-0">
                    {data.recentReplies.slice(0, 8).map((reply) => {
                      const rType = reply.reply_type || "human";
                      const badgeCfg =
                        rType === "ooo"
                          ? {
                              tone: "info" as const,
                              label: "Fuera de oficina · reintento en 4 días",
                            }
                          : rType === "bounce"
                            ? { tone: "danger" as const, label: "Rebote" }
                            : {
                                tone: "success" as const,
                                label: "Respuesta humana",
                              };
                      const senderDisplay = reply.lead
                        ? [reply.lead.first_name, reply.lead.last_name]
                            .filter(Boolean)
                            .join(" ")
                            .trim() ||
                          reply.lead.company?.name ||
                          reply.from_email
                        : reply.from_email;

                      return (
                        <li
                          key={reply.id}
                          className="flex flex-wrap justify-between gap-3 items-center py-3 border-t border-border"
                        >
                          <div className="min-w-0 flex-1">
                            {onOpenConversation && reply.lead_id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenConversation(reply.lead_id)
                                }
                                className="font-semibold text-ink hover:text-brand-ink hover:underline text-left truncate block max-w-full cursor-pointer rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                              >
                                {reply.subject || "Respuesta sin asunto"}
                              </button>
                            ) : (
                              <div className="font-semibold text-ink truncate">
                                {reply.subject || "Respuesta sin asunto"}
                              </div>
                            )}
                            <div className="text-[13px] leading-[18px] text-ink-muted truncate">
                              {senderDisplay}
                            </div>
                          </div>

                          <div className="flex gap-2.5 items-center whitespace-nowrap">
                            <Badge tone={badgeCfg.tone}>{badgeCfg.label}</Badge>
                            <span className="text-[12px] leading-[16px] text-ink-muted">
                              {formatRelativeAr(reply.received_at)}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          </div>
        </>
      )}

      {/* Modal: Confirmar salida de Horarios con cambios sin guardar */}
      <ModalDialog
        isOpen={Boolean(pendingTab)}
        onClose={() => setPendingTab(null)}
        ariaLabelledBy="discard-schedule-title"
        maxWidthClassName="max-w-[460px]"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="discard-schedule-title"
              className="font-display text-[22px] leading-[28px] font-semibold text-ink"
            >
              Tenés cambios sin guardar
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
              Si cambiás de pestaña ahora, vas a perder los cambios que hiciste
              en la agenda general.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => setPendingTab(null)}
            className="w-9 h-9 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>

        <footer className="flex justify-end gap-2 pt-2">
          <Button
            variant="secondary"
            size="lg"
            onClick={() => setPendingTab(null)}
          >
            Seguir editando
          </Button>
          <button
            type="button"
            onClick={() => {
              if (!pendingTab) return;
              const next = pendingTab;
              setPendingTab(null);
              setIsScheduleDirty(false);
              setSubTab(next);
            }}
            className="inline-flex items-center justify-center gap-2 h-[var(--control-lg)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-danger-fg hover:opacity-90 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            Descartar cambios
          </button>
        </footer>
      </ModalDialog>
    </div>
  );
}
