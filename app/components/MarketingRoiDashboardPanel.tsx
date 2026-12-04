"use client";

import React from "react";
import {
  type MarketingRoiOverviewData,
  type MarketingRoiFilters,
} from "@/app/actions/marketing-roi";
import { type LeadSource } from "@/types/database";
import {
  DollarSign,
  TrendingUp,
  UserCheck,
  Award,
  Wallet,
  Target,
  Filter,
  Briefcase,
  Clock,
} from "lucide-react";

interface MarketingRoiDashboardPanelProps {
  overview: MarketingRoiOverviewData;
  sources: LeadSource[];
  filters: MarketingRoiFilters;
  onChangeFilters: (next: MarketingRoiFilters) => void;
  onRefresh?: () => Promise<void> | void;
  onOpenInvestments?: () => void;
  onOpenDerivados?: () => void;
}

function fmtUsd(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return `USD ${Number(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function MarketingRoiDashboardPanel({
  overview,
  sources,
  filters,
  onChangeFilters,
}: MarketingRoiDashboardPanelProps) {
  const { funnel, sourceBreakdown, salesRepBreakdown } = overview;

  const applyPreset = (preset: "all" | "month" | "30d" | "90d" | "year") => {
    const today = new Date();
    const toStr = today.toISOString().slice(0, 10);

    if (preset === "all") {
      onChangeFilters({ ...filters, dateFrom: undefined, dateTo: undefined });
      return;
    }
    if (preset === "month") {
      const from = `${toStr.slice(0, 7)}-01`;
      onChangeFilters({ ...filters, dateFrom: from, dateTo: toStr });
      return;
    }
    if (preset === "year") {
      const from = `${toStr.slice(0, 4)}-01-01`;
      onChangeFilters({ ...filters, dateFrom: from, dateTo: toStr });
      return;
    }
    const days = preset === "30d" ? 30 : 90;
    const past = new Date(today.getTime() - days * 86400 * 1000);
    onChangeFilters({ ...filters, dateFrom: past.toISOString().slice(0, 10), dateTo: toStr });
  };

  const funnelStages = [
    { label: "Contactos en Base", value: funnel.totalContacts, color: "bg-slate-600" },
    { label: "Contactados", value: funnel.contactedContacts, color: "bg-amber-500" },
    { label: "Respuestas Humanas", value: funnel.humanReplies, color: "bg-blue-500" },
    { label: "Leads a Comercial", value: funnel.deliveredLeads, color: "bg-purple-600" },
    { label: "Cotizados en Odoo", value: funnel.quotedLeads, color: "bg-indigo-600" },
    { label: "Ventas Cerradas", value: funnel.wonLeads, color: "bg-emerald-600" },
  ];
  const maxFunnel = Math.max(1, ...funnelStages.map((s) => s.value));

  return (
    <div className="space-y-4">
      {/* Barra de filtros de período y fuente */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500 font-semibold flex items-center gap-1 mr-1">
            <Filter className="h-3.5 w-3.5" />
            Período:
          </span>
          <button
            onClick={() => applyPreset("all")}
            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
              !filters.dateFrom && !filters.dateTo
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Todo
          </button>
          <button
            onClick={() => applyPreset("month")}
            className="px-2.5 py-1 rounded-lg font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            Este mes
          </button>
          <button
            onClick={() => applyPreset("30d")}
            className="px-2.5 py-1 rounded-lg font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            Últimos 30d
          </button>
          <button
            onClick={() => applyPreset("90d")}
            className="px-2.5 py-1 rounded-lg font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            Últimos 90d
          </button>
          <button
            onClick={() => applyPreset("year")}
            className="px-2.5 py-1 rounded-lg font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            Este año
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={filters.dateFrom || ""}
            onChange={(e) =>
              onChangeFilters({ ...filters, dateFrom: e.target.value || undefined })
            }
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
            title="Desde"
          />
          <span className="text-slate-400">→</span>
          <input
            type="date"
            value={filters.dateTo || ""}
            onChange={(e) =>
              onChangeFilters({ ...filters, dateTo: e.target.value || undefined })
            }
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
            title="Hasta"
          />
          <select
            value={filters.sourceId || ""}
            onChange={(e) =>
              onChangeFilters({ ...filters, sourceId: e.target.value || undefined })
            }
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs bg-white"
          >
            <option value="">Todas las fuentes</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 6 KPIs Ejecutivos */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Inversión Marketing</span>
            <Wallet className="h-4 w-4 text-slate-500" />
          </div>
          <p className="text-lg font-bold text-slate-900 mt-1 font-mono">
            {fmtUsd(funnel.totalInvestmentUsd)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Gastos cargados en USD</p>
        </div>

        <div className="rounded-xl border border-purple-200 bg-purple-50/40 p-4">
          <div className="flex items-center justify-between text-xs text-purple-700 font-semibold">
            <span>Leads a Comercial</span>
            <UserCheck className="h-4 w-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-purple-900 mt-1">{funnel.deliveredLeads}</p>
          <p className="text-[11px] text-purple-700 mt-0.5">
            {funnel.qualificationRatePct}% calidad válida ({funnel.disqualifiedLeads} desc.)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>CPL Real</span>
            <Target className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="text-lg font-bold text-indigo-700 mt-1 font-mono">
            {fmtUsd(funnel.cplUsd)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Costo por Lead derivado</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cotizado (Odoo)</span>
            <Briefcase className="h-4 w-4 text-blue-500" />
          </div>
          <p className="text-lg font-bold text-blue-700 mt-1 font-mono">
            {fmtUsd(funnel.totalQuotedUsd)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {funnel.quotedLeads} oportunidades cotizadas
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
            <span>Ventas Cerradas</span>
            <DollarSign className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-lg font-bold text-emerald-700 mt-1 font-mono">
            {fmtUsd(funnel.totalWonUsd)}
          </p>
          <p className="text-[11px] text-emerald-700 mt-0.5">
            {funnel.wonLeads} cierres ({funnel.winRatePct}% de leads)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>ROI Neto & CAC</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p
            className={`text-xl font-bold mt-1 font-mono ${
              funnel.roiPct === null
                ? "text-slate-900"
                : funnel.roiPct >= 0
                  ? "text-emerald-700"
                  : "text-rose-700"
            }`}
          >
            {funnel.roiPct !== null ? `${funnel.roiPct > 0 ? "+" : ""}${funnel.roiPct}%` : "—"}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            CAC: {fmtUsd(funnel.cacUsd)}
            {funnel.avgDaysToClose !== null ? ` · ${funnel.avgDaysToClose}d cierre` : ""}
          </p>
        </div>
      </div>

      {/* Embudo completo Marketing -> Comercial */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Embudo Marketing → Comercial (Odoo)
          </h3>
          <span className="text-[11px] text-slate-500">
            Conversión Cotización → Venta: <strong>{funnel.quoteToWinPct}%</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {funnelStages.map((st) => {
            const widthPct = Math.max(8, Math.round((st.value / maxFunnel) * 100));
            return (
              <div
                key={st.label}
                className="rounded-lg border border-slate-100 bg-slate-50/60 p-3 space-y-1.5"
              >
                <span className="text-[11px] font-semibold text-slate-600 block">
                  {st.label}
                </span>
                <span className="text-xl font-bold text-slate-900 block">{st.value}</span>
                <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${st.color} rounded-full`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rendimiento por Fuente de Leads */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Award className="h-4 w-4 text-indigo-600" />
            Contraste Inversión vs. Leads y Ventas por Fuente
          </h3>
          <span className="text-[11px] text-slate-500">
            Cuál origen genera Leads reales al menor CPL y mayor venta cerrada
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Fuente</th>
                <th className="px-4 py-2.5 text-right">Inversión USD</th>
                <th className="px-4 py-2.5 text-right">Contactos</th>
                <th className="px-4 py-2.5 text-right">Respuestas</th>
                <th className="px-4 py-2.5 text-right">Leads a Com.</th>
                <th className="px-4 py-2.5 text-right">CPL (USD)</th>
                <th className="px-4 py-2.5 text-right">Cotizados</th>
                <th className="px-4 py-2.5 text-right">Ventas Cerradas</th>
                <th className="px-4 py-2.5 text-right">ROI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {sourceBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-slate-400">
                    Sin datos en el período seleccionado.
                  </td>
                </tr>
              ) : (
                sourceBreakdown.map((r) => (
                  <tr key={r.sourceId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {r.sourceName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {r.investmentUsd > 0 ? fmtUsd(r.investmentUsd) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right">{r.contactsCount}</td>
                    <td className="px-4 py-2.5 text-right text-blue-700 font-semibold">
                      {r.repliesCount}
                    </td>
                    <td className="px-4 py-2.5 text-right text-purple-700 font-bold">
                      {r.deliveredLeads}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-indigo-700 font-semibold">
                      {fmtUsd(r.cplUsd)}
                    </td>
                    <td className="px-4 py-2.5 text-right">{r.quotedLeads}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">
                      {r.wonLeads > 0 ? `${r.wonLeads} (${fmtUsd(r.wonUsd)})` : "0"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold">
                      {r.roiPct !== null ? (
                        <span className={r.roiPct >= 0 ? "text-emerald-700" : "text-rose-700"}>
                          {r.roiPct > 0 ? "+" : ""}
                          {r.roiPct}%
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Seguimiento Comercial: Calidad Marketing vs Eficiencia Ventas */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-purple-600" />
            Seguimiento Comercial por Ejecutivo (Calidad de Leads vs. Eficiencia de Cierre)
          </h3>
          <span className="text-[11px] text-slate-500">
            % No Califica mide puntería de Marketing · Tasa y Días de Cierre miden gestión Comercial
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Comercial Asignado</th>
                <th className="px-4 py-2.5 text-right">Leads Recibidos</th>
                <th className="px-4 py-2.5 text-right">En Gestión</th>
                <th className="px-4 py-2.5 text-right">Cotizados</th>
                <th className="px-4 py-2.5 text-right">Ganados</th>
                <th className="px-4 py-2.5 text-right">Perdidos</th>
                <th className="px-4 py-2.5 text-right">No Califica</th>
                <th className="px-4 py-2.5 text-right">Tasa Cierre</th>
                <th className="px-4 py-2.5 text-right">Prom. Cierre</th>
                <th className="px-4 py-2.5 text-right">Facturado USD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {salesRepBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-6 text-center text-slate-400">
                    Todavía no hay leads entregados al equipo comercial en este período.
                  </td>
                </tr>
              ) : (
                salesRepBreakdown.map((rep) => (
                  <tr key={rep.salesEmail} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                      {rep.salesEmail}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-purple-700">
                      {rep.deliveredLeads}
                    </td>
                    <td className="px-4 py-2.5 text-right">{rep.inProgressLeads}</td>
                    <td className="px-4 py-2.5 text-right text-indigo-700 font-semibold">
                      {rep.quotedLeads}
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 font-bold">
                      {rep.wonLeads}
                    </td>
                    <td className="px-4 py-2.5 text-right text-amber-700">{rep.lostLeads}</td>
                    <td className="px-4 py-2.5 text-right text-rose-700">
                      {rep.disqualifiedLeads} ({rep.disqualificationRatePct}%)
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                      {rep.winRatePct}%
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-500">
                      {rep.avgDaysToClose !== null ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {rep.avgDaysToClose}d
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">
                      {fmtUsd(rep.wonUsd)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
