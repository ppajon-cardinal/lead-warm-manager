"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  getAnalyticsDashboard,
  updateWarmupControls,
  syncImapNowAction,
  type AnalyticsDashboardData,
} from "@/app/actions/analytics";
import {
  getMarketingRoiOverview,
  type MarketingRoiFilters,
  type MarketingRoiOverviewData,
} from "@/app/actions/marketing-roi";
import { SendingSchedulePanel } from "@/app/components/SendingSchedulePanel";
import { MarketingRoiDashboardPanel } from "@/app/components/MarketingRoiDashboardPanel";
import { MarketingLeadsPanel } from "@/app/components/MarketingLeadsPanel";
import { MarketingInvestmentsPanel } from "@/app/components/MarketingInvestmentsPanel";
import {
  BarChart3,
  ShieldCheck,
  ShieldAlert,
  MailCheck,
  MousePointerClick,
  Eye,
  AlertTriangle,
  MessageSquare,
  Pause,
  Play,
  Loader2,
  RefreshCw,
  Clock,
  Inbox,
  UserCheck,
  Wallet,
  TrendingUp,
} from "lucide-react";

interface AnalyticsViewProps {
  onSourcesUpdated?: () => void;
  onOpenConversation?: (leadId: string) => void;
}

type AnalyticsSubTab = "roi" | "leads" | "investments" | "deliverability" | "schedule";

export function AnalyticsView({
  onSourcesUpdated,
  onOpenConversation,
}: AnalyticsViewProps) {
  const [subTab, setSubTab] = useState<AnalyticsSubTab>("roi");
  const [data, setData] = useState<AnalyticsDashboardData | null>(null);
  const [roiOverview, setRoiOverview] = useState<MarketingRoiOverviewData | null>(null);
  const [filters, setFilters] = useState<MarketingRoiFilters>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdatingWarmup, setIsUpdatingWarmup] = useState(false);
  const [dailyLimitInput, setDailyLimitInput] = useState(30);
  const [isSyncingImap, setIsSyncingImap] = useState(false);
  const [imapFeedback, setImapFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const [analyticsRes, roiRes] = await Promise.all([
        getAnalyticsDashboard(),
        getMarketingRoiOverview(filters),
      ]);
      setData(analyticsRes);
      setRoiOverview(roiRes);
      setDailyLimitInput(analyticsRes.warmup.current_daily_limit);
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTogglePause = async () => {
    if (!data) return;
    setIsUpdatingWarmup(true);
    await updateWarmupControls({ isPaused: !data.warmup.is_paused });
    await load();
    setIsUpdatingWarmup(false);
  };

  const handleSaveLimit = async () => {
    setIsUpdatingWarmup(true);
    await updateWarmupControls({ dailyLimit: dailyLimitInput });
    await load();
    setIsUpdatingWarmup(false);
  };

  const handleSyncImap = async () => {
    setIsSyncingImap(true);
    setImapFeedback(null);
    try {
      const res = await syncImapNowAction();
      if (!res.configured) {
        setImapFeedback("Faltan las variables IMAP_HOST, IMAP_USER y IMAP_PASSWORD en Coolify.");
      } else if (!res.ok) {
        setImapFeedback(`Error IMAP: ${res.error}`);
      } else {
        setImapFeedback(
          `Revisados ${res.checkedCount} mensajes nuevos (${res.humanReplies} respuestas reales, ${res.oooReplies} Out-of-Office pospuestos, ${res.bounces} rebotes).`
        );
      }
      await load();
      if (res.ok && (res.humanReplies > 0 || res.oooReplies > 0 || res.bounces > 0)) {
        onSourcesUpdated?.();
      }
    } finally {
      setIsSyncingImap(false);
    }
  };

  if (isLoading || !data || !roiOverview) {
    return (
      <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        <span>Calculando Leads, Inversiones USD, Ventas Cerradas y ROI...</span>
      </div>
    );
  }

  const { deliverability, sources, recentReplies, recentFailures, warmup, imap } = data;
  const bounceDanger = deliverability.bounceRatePct >= warmup.max_bounce_rate_pct;
  const bounceWarn =
    !bounceDanger && deliverability.bounceRatePct >= warmup.max_bounce_rate_pct * 0.65;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pb-6 pr-1">
      {/* Sub-navegación interna */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl shadow-2xs">
          <button
            onClick={() => setSubTab("roi")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === "roi"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>Tablero CPL & ROI</span>
          </button>

          <button
            onClick={() => setSubTab("leads")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === "leads"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            <span>Leads Entregados</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                subTab === "leads"
                  ? "bg-white/20 text-white"
                  : "bg-purple-100 text-purple-700"
              }`}
            >
              {roiOverview.marketingLeads.length}
            </span>
          </button>

          <button
            onClick={() => setSubTab("investments")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === "investments"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Inversiones USD</span>
          </button>

          <button
            onClick={() => setSubTab("deliverability")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === "deliverability"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Entregabilidad & IMAP</span>
          </button>

          <button
            onClick={() => setSubTab("schedule")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              subTab === "schedule"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Agenda de Envíos (ART)</span>
          </button>
        </div>

        <button
          onClick={load}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer shadow-2xs"
          title="Refrescar todos los datos"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Actualizar</span>
        </button>
      </div>

      {subTab === "roi" && (
        <MarketingRoiDashboardPanel
          overview={roiOverview}
          sources={sources}
          filters={filters}
          onChangeFilters={setFilters}
        />
      )}

      {subTab === "leads" && (
        <MarketingLeadsPanel
          leads={roiOverview.marketingLeads}
          sources={sources}
          defaultSalesEmail={warmup.default_sales_email || ""}
          onRefresh={load}
          onOpenConversation={onOpenConversation}
        />
      )}

      {subTab === "investments" && (
        <MarketingInvestmentsPanel
          investments={roiOverview.investments}
          sources={sources}
          onRefresh={load}
        />
      )}

      {subTab === "schedule" && (
        <SendingSchedulePanel
          warmup={warmup}
          sources={sources}
          onRefresh={load}
          onSourcesUpdated={onSourcesUpdated}
        />
      )}

      {subTab === "deliverability" && (
        <>
          {/* Header + Control de Warmup */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-indigo-600" />
                Salud de Dominio, Entregabilidad & IMAP
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Monitoreo en tiempo real de salud de dominio (circuit breaker en{" "}
                {warmup.max_bounce_rate_pct}% de rebote) y detección automática en casilla.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                <span className="text-slate-600 font-medium">Tope diario (máx 30):</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={dailyLimitInput}
                  onChange={(e) => setDailyLimitInput(Number(e.target.value))}
                  className="w-12 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-center font-bold text-slate-900"
                />
                <button
                  disabled={isUpdatingWarmup}
                  onClick={handleSaveLimit}
                  className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  Guardar
                </button>
              </div>

              <button
                disabled={isUpdatingWarmup}
                onClick={handleTogglePause}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer disabled:opacity-50 ${
                  warmup.is_paused
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                }`}
              >
                {warmup.is_paused ? (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    <span>Reanudar Envíos</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Pausar Envíos</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* KPIs de Entregabilidad */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Emails Enviados</span>
                <MailCheck className="h-4 w-4 text-indigo-500" />
              </div>
              <p className="text-2xl font-bold text-slate-900 mt-1">{deliverability.totalSent}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {deliverability.failed} fallos técnicos
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Entregados</span>
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-bold text-emerald-700 mt-1">
                {deliverability.deliveryRatePct}%
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {deliverability.delivered} confirmados
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tasa de Apertura</span>
                <Eye className="h-4 w-4 text-blue-500" />
              </div>
              <p className="text-2xl font-bold text-blue-700 mt-1">
                {deliverability.openRatePct}%
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {deliverability.opened} aperturas
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Tasa de Clics</span>
                <MousePointerClick className="h-4 w-4 text-purple-500" />
              </div>
              <p className="text-2xl font-bold text-purple-700 mt-1">
                {deliverability.clickRatePct}%
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {deliverability.clicked} clics
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                bounceDanger
                  ? "border-rose-300 bg-rose-50"
                  : bounceWarn
                    ? "border-amber-300 bg-amber-50"
                    : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Tasa de Rebote</span>
                {bounceDanger ? (
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                )}
              </div>
              <p
                className={`text-2xl font-bold mt-1 ${
                  bounceDanger
                    ? "text-rose-700"
                    : bounceWarn
                      ? "text-amber-700"
                      : "text-slate-900"
                }`}
              >
                {deliverability.bounceRatePct}%
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {deliverability.bounced} rebotes (límite {warmup.max_bounce_rate_pct}%)
              </p>
            </div>
          </div>

          {/* Errores recientes */}
          {recentFailures.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 overflow-hidden shadow-2xs">
              <div className="px-4 py-3 border-b border-rose-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-rose-900 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Últimos Fallos de Envío ({recentFailures.length})
                </h3>
                <span className="text-[11px] text-rose-700 font-medium">
                  Detalle devuelto por Resend / servidor
                </span>
              </div>
              <div className="divide-y divide-rose-100 bg-white">
                {recentFailures.map((f) => (
                  <div
                    key={f.id}
                    className="px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-slate-900">
                        {f.lead_email}
                      </span>
                      <p className="text-rose-700 font-medium mt-0.5">
                        {f.error_message || "Error desconocido"}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(f.sent_at).toLocaleString("es-AR")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* IMAP Inbox */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-blue-600" />
                  Respuestas Entrantes & Filtro Out-of-Office
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                  {imap.configured ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <Inbox className="h-3 w-3" /> IMAP activo ({imap.accountEmail})
                      </span>
                      {imap.lastCheckedAt && (
                        <span>
                          · Último chequeo:{" "}
                          {new Date(imap.lastCheckedAt).toLocaleString("es-AR")}
                        </span>
                      )}
                      {imap.lastStatus === "error" && imap.lastError && (
                        <span className="text-rose-600 font-medium">
                          · Error: {imap.lastError}
                        </span>
                      )}
                    </>
                  ) : (
                    <span>
                      IMAP no configurado aún (cargá <code>IMAP_HOST</code>,{" "}
                      <code>IMAP_USER</code>, <code>IMAP_PASSWORD</code> en Coolify)
                    </span>
                  )}
                </p>
              </div>

              {imap.configured && (
                <button
                  disabled={isSyncingImap}
                  onClick={handleSyncImap}
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-semibold text-indigo-700 cursor-pointer disabled:opacity-50"
                >
                  {isSyncingImap ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Revisar Casilla Ahora (IMAP)</span>
                </button>
              )}
            </div>

            {imapFeedback && (
              <div className="px-4 py-2 bg-indigo-50 border-b border-indigo-100 text-xs text-indigo-800 font-medium">
                {imapFeedback}
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {recentReplies.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Todavía no se registraron respuestas entrantes.
                </div>
              ) : (
                recentReplies.map((reply) => {
                  const rType = reply.reply_type || "human";
                  const typeBadge =
                    rType === "ooo"
                      ? {
                          label: "Out of Office (+4d)",
                          cls: "bg-amber-50 text-amber-800 border-amber-200",
                        }
                      : rType === "bounce"
                        ? {
                            label: "Rebote NDR",
                            cls: "bg-rose-50 text-rose-700 border-rose-200",
                          }
                        : {
                            label: "Respuesta Humana",
                            cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
                          };
                  return (
                    <div key={reply.id} className="p-4 hover:bg-slate-50/70 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${typeBadge.cls}`}
                          >
                            {typeBadge.label}
                          </span>
                          <span className="font-bold text-slate-900">
                            {reply.lead?.company?.name || reply.from_email}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            ({reply.from_email})
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 flex items-center gap-2">
                          <span>{new Date(reply.received_at).toLocaleString("es-AR")}</span>
                          {onOpenConversation && (
                            <button
                              onClick={() => onOpenConversation(reply.lead_id)}
                              className="text-indigo-600 hover:text-indigo-800 font-semibold underline cursor-pointer"
                            >
                              Ver hilo / Derivar →
                            </button>
                          )}
                        </span>
                      </div>
                      {reply.subject && (
                        <p className="text-xs font-semibold text-indigo-700">{reply.subject}</p>
                      )}
                      {reply.body_text && (
                        <p className="text-xs text-slate-600 line-clamp-3 whitespace-pre-line">
                          {reply.body_text}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
