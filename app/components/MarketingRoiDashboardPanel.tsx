"use client";

import React from "react";
import {
  type MarketingRoiOverviewData,
  type MarketingRoiFilters,
} from "@/app/actions/marketing-roi";
import { type LeadSource } from "@/types/database";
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
  GlassPanel,
  Select,
} from "@/app/components/ui";
import { Check, RefreshCw } from "lucide-react";

export interface MarketingRoiDashboardPanelProps {
  overview: MarketingRoiOverviewData;
  sources: LeadSource[];
  filters: MarketingRoiFilters;
  onChangeFilters: (next: MarketingRoiFilters) => void;
  onRefresh?: () => Promise<void> | void;
  onOpenInvestments?: () => void;
  onOpenDerivados?: () => void;
}

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function fmtUsdAr(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  const num = Number(val);
  const formatted = Number.isInteger(num)
    ? num.toLocaleString("es-AR", { maximumFractionDigits: 0 })
    : num.toLocaleString("es-AR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
  return `USD ${formatted}`;
}

function fmtPctAr(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return `${Number(val).toLocaleString("es-AR", {
    maximumFractionDigits: 1,
  })} %`;
}

function fmtPctSignedAr(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  const num = Number(val);
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toLocaleString("es-AR", {
    maximumFractionDigits: 1,
  })} %`;
}

function stepConversionPct(part: number, prev: number): number {
  if (prev <= 0) return 0;
  return Number(((part / prev) * 100).toFixed(1));
}

export function MarketingRoiDashboardPanel({
  overview,
  sources,
  filters,
  onChangeFilters,
  onRefresh,
  onOpenInvestments,
  onOpenDerivados,
}: MarketingRoiDashboardPanelProps) {
  const { funnel, sourceBreakdown, salesRepBreakdown } = overview;

  const applyPreset = (preset: "all" | "month" | "90d" | "year") => {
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
    const past = new Date(today.getTime() - 90 * 86400 * 1000);
    onChangeFilters({
      ...filters,
      dateFrom: past.toISOString().slice(0, 10),
      dateTo: toStr,
    });
  };

  const funnelRows = [
    {
      label: "Contactos",
      value: funnel.totalContacts,
      caption: null as string | null,
    },
    {
      label: "Respondieron",
      value: funnel.humanReplies,
      caption: `${fmtPctAr(
        stepConversionPct(funnel.humanReplies, funnel.totalContacts)
      )} de los contactos`,
    },
    {
      label: "Derivados a comercial",
      value: funnel.deliveredLeads,
      caption: `${fmtPctAr(
        stepConversionPct(funnel.deliveredLeads, funnel.humanReplies)
      )} de quienes respondieron`,
    },
    {
      label: "Cotizados",
      value: funnel.quotedLeads,
      caption: `${fmtPctAr(
        stepConversionPct(funnel.quotedLeads, funnel.deliveredLeads)
      )} de los derivados`,
    },
    {
      label: "Ganados",
      value: funnel.wonLeads,
      caption: `${fmtPctAr(
        stepConversionPct(funnel.wonLeads, funnel.quotedLeads)
      )} de los cotizados`,
    },
  ];

  const maxFunnel = Math.max(1, ...funnelRows.map((r) => r.value));
  const hasAnyFilter = Boolean(
    filters.dateFrom || filters.dateTo || filters.sourceId
  );

  // Subtítulo del indicador destacado: muestra CAC o promedio de cierre solo si existen
  const heroSubtitleParts: string[] = [];
  if (funnel.cacUsd !== null && funnel.cacUsd !== undefined) {
    heroSubtitleParts.push(`Costo por venta: ${fmtUsdAr(funnel.cacUsd)}`);
  }
  if (funnel.avgDaysToClose !== null && funnel.avgDaysToClose !== undefined) {
    heroSubtitleParts.push(
      `Promedio de cierre: ${fmtIntAr(Math.round(funnel.avgDaysToClose))} días`
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Filtros de período y fuente */}
      <Card
        as="section"
        aria-label="Filtros"
        className="px-5 py-4 flex flex-wrap gap-4 items-end"
      >
        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[152px]">
          <span>Desde</span>
          <Field
            type="date"
            value={filters.dateFrom || ""}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                dateFrom: e.target.value || undefined,
              })
            }
            className="font-normal tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[152px]">
          <span>Hasta</span>
          <Field
            type="date"
            value={filters.dateTo || ""}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                dateTo: e.target.value || undefined,
              })
            }
            className="font-normal tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[196px]">
          <span>Fuente</span>
          <Select
            value={filters.sourceId || ""}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                sourceId: e.target.value || undefined,
              })
            }
            className="font-normal"
          >
            <option value="">Todas las fuentes</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>

        <div className="flex flex-wrap items-center gap-1 pb-0.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => applyPreset("month")}
          >
            Este mes
          </Button>
          <Button variant="ghost" size="sm" onClick={() => applyPreset("90d")}>
            Último trimestre
          </Button>
          <Button variant="ghost" size="sm" onClick={() => applyPreset("year")}>
            Este año
          </Button>
          {hasAnyFilter && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChangeFilters({})}
            >
              Todo el período
            </Button>
          )}
        </div>

        {onRefresh && (
          <Button
            variant="secondary"
            className="ml-auto"
            onClick={() => onRefresh()}
          >
            <RefreshCw
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            Actualizar datos
          </Button>
        )}
      </Card>

      {/* Cinco indicadores (GlassPanel; el de retorno destacado en lima) */}
      <section aria-label="Indicadores" className="kpi-grid">
        <GlassPanel
          as="div"
          variant="light"
          radius="xl"
          className="p-5 flex flex-col gap-1.5"
        >
          <div className="text-[13px] leading-[18px] font-semibold text-ink">
            Inversión
          </div>
          <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
            {fmtUsdAr(funnel.totalInvestmentUsd)}
          </div>
          <div className="text-[13px] leading-[18px] text-ink-muted">
            Gastos cargados en el período
          </div>
        </GlassPanel>

        <GlassPanel
          as="div"
          variant="light"
          radius="xl"
          className="p-5 flex flex-col gap-1.5"
        >
          <div className="text-[13px] leading-[18px] font-semibold text-ink">
            Leads a comercial
          </div>
          <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
            {fmtIntAr(funnel.deliveredLeads)}
          </div>
          <div className="text-[13px] leading-[18px] text-ink-muted">
            {fmtIntAr(funnel.quotedLeads)} ya tienen cotización
          </div>
        </GlassPanel>

        <GlassPanel
          as="div"
          variant="light"
          radius="xl"
          className="p-5 flex flex-col gap-1.5"
        >
          <div className="text-[13px] leading-[18px] font-semibold text-ink">
            Costo por lead
          </div>
          <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
            {fmtUsdAr(funnel.cplUsd)}
          </div>
          <div className="text-[13px] leading-[18px] text-ink-muted">
            Inversión ÷ leads derivados
          </div>
        </GlassPanel>

        <GlassPanel
          as="div"
          variant="light"
          radius="xl"
          className="p-5 flex flex-col gap-1.5"
        >
          <div className="text-[13px] leading-[18px] font-semibold text-ink">
            Ventas cerradas
          </div>
          <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
            {fmtIntAr(funnel.wonLeads)}
          </div>
          <div className="text-[13px] leading-[18px] text-ink-muted">
            {fmtUsdAr(funnel.totalWonUsd)} facturados
          </div>
        </GlassPanel>

        {/* Indicador destacado en lima con borde olive */}
        <div className="p-5 rounded-xl bg-brand text-on-brand border border-olive flex flex-col gap-1.5">
          <div className="text-[13px] leading-[18px] font-semibold text-ink">
            Retorno de la inversión
          </div>
          <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
            {fmtPctSignedAr(funnel.roiPct)}
          </div>
          {heroSubtitleParts.length > 0 && (
            <div className="text-[13px] leading-[18px] text-ink-muted">
              {heroSubtitleParts.join(" · ")}
            </div>
          )}
        </div>
      </section>

      {/* Del contacto a la venta */}
      <Card as="section" className="p-0 overflow-hidden">
        <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
              Del contacto a la venta
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Cuántos leads llegan a cada etapa.
            </p>
          </div>
        </header>

        <div className="px-6 pb-6 flex flex-col gap-3.5">
          {funnelRows.map((row) => {
            const rawPct =
              row.value <= 0 ? 0 : Math.max(1.2, (row.value / maxFunnel) * 100);
            const clampedPct = Math.min(100, rawPct);

            return (
              <React.Fragment key={row.label}>
                <div className="funnel-row">
                  <div className="text-[14px] leading-[20px] font-semibold text-ink">
                    {row.label}
                  </div>
                  <div className="bg-surface-muted rounded-sm h-[28px] overflow-hidden">
                    {clampedPct > 0 && (
                      <div
                        className="h-full rounded-sm bg-olive"
                        style={{ width: `${clampedPct}%` }}
                      />
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-display tabular-nums text-[20px] leading-[26px] font-semibold text-ink">
                      {fmtIntAr(row.value)}
                    </span>
                  </div>
                </div>
                {row.caption && (
                  <div className="funnel-caption text-[12px] leading-[16px] text-ink-muted">
                    {row.caption}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </Card>

      {/* Rendimiento por fuente */}
      <Card as="section" className="p-0 overflow-hidden">
        <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
              Rendimiento por fuente
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Qué fuente de leads rinde más por cada dólar invertido.
            </p>
          </div>
          {onOpenInvestments && (
            <Button variant="ghost" size="sm" onClick={onOpenInvestments}>
              Cargar inversión
            </Button>
          )}
        </header>

        <DataTable className="min-w-[1040px]">
          <DataTableHead>
            <tr>
              <DataTableHeaderCell>Fuente</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Inversión</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Contactos</DataTableHeaderCell>
              <DataTableHeaderCell align="right">
                Respuestas
              </DataTableHeaderCell>
              <DataTableHeaderCell align="right">Derivados</DataTableHeaderCell>
              <DataTableHeaderCell align="right">
                Costo por lead
              </DataTableHeaderCell>
              <DataTableHeaderCell align="right">Cotizados</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Ganados</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Facturado</DataTableHeaderCell>
              <DataTableHeaderCell>Retorno</DataTableHeaderCell>
            </tr>
          </DataTableHead>

          <DataTableBody>
            {sourceBreakdown.length === 0 ? (
              <DataTableRow>
                <DataTableCell
                  colSpan={10}
                  className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                >
                  Sin datos en el período seleccionado.
                </DataTableCell>
              </DataTableRow>
            ) : (
              sourceBreakdown.map((r) => (
                <DataTableRow key={r.sourceId} className="whitespace-nowrap">
                  <DataTableCell>
                    <span className="font-bold text-ink">{r.sourceName}</span>
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {r.investmentUsd > 0 ? fmtUsdAr(r.investmentUsd) : "—"}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(r.contactsCount)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(r.repliesCount)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(r.deliveredLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtUsdAr(r.cplUsd)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(r.quotedLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(r.wonLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {r.wonUsd > 0 ? fmtUsdAr(r.wonUsd) : "—"}
                  </DataTableCell>
                  <DataTableCell>
                    {r.roiPct !== null ? (
                      r.roiPct >= 0 ? (
                        <Badge tone="success" className="tabular-nums">
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          {fmtPctSignedAr(r.roiPct)}
                        </Badge>
                      ) : (
                        <Badge tone="danger" className="tabular-nums">
                          {fmtPctSignedAr(r.roiPct)}
                        </Badge>
                      )
                    ) : (
                      <span className="text-ink-subtle">—</span>
                    )}
                  </DataTableCell>
                </DataTableRow>
              ))
            )}
          </DataTableBody>
        </DataTable>
      </Card>

      {/* Equipo comercial */}
      <Card as="section" className="p-0 overflow-hidden">
        <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
              Equipo comercial
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Cómo avanza cada vendedor con los leads que recibió.
            </p>
          </div>
          {onOpenDerivados && (
            <Button variant="ghost" size="sm" onClick={onOpenDerivados}>
              Ver los leads derivados
            </Button>
          )}
        </header>

        <DataTable className="min-w-[900px]">
          <DataTableHead>
            <tr>
              <DataTableHeaderCell>Vendedor</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Recibidos</DataTableHeaderCell>
              <DataTableHeaderCell align="right">
                En gestión
              </DataTableHeaderCell>
              <DataTableHeaderCell align="right">Cotizados</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Ganados</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Perdidos</DataTableHeaderCell>
              <DataTableHeaderCell align="right">
                No califica
              </DataTableHeaderCell>
              <DataTableHeaderCell align="right">Cierre</DataTableHeaderCell>
              <DataTableHeaderCell align="right">
                Días al cierre
              </DataTableHeaderCell>
              <DataTableHeaderCell align="right">Facturado</DataTableHeaderCell>
            </tr>
          </DataTableHead>

          <DataTableBody>
            {salesRepBreakdown.length === 0 ? (
              <DataTableRow>
                <DataTableCell
                  colSpan={10}
                  className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                >
                  Todavía no hay leads derivados al equipo comercial en este
                  período.
                </DataTableCell>
              </DataTableRow>
            ) : (
              salesRepBreakdown.map((rep) => (
                <DataTableRow
                  key={rep.salesEmail}
                  className="whitespace-nowrap"
                >
                  <DataTableCell>
                    <span className="font-bold text-ink">{rep.salesEmail}</span>
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(rep.deliveredLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(rep.inProgressLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(rep.quotedLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(rep.wonLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(rep.lostLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtIntAr(rep.disqualifiedLeads)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {fmtPctAr(rep.winRatePct)}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {rep.avgDaysToClose !== null
                      ? `${fmtIntAr(Math.round(rep.avgDaysToClose))} días`
                      : "—"}
                  </DataTableCell>
                  <DataTableCell align="right" numeric>
                    {rep.wonUsd > 0 ? fmtUsdAr(rep.wonUsd) : "—"}
                  </DataTableCell>
                </DataTableRow>
              ))
            )}
          </DataTableBody>
        </DataTable>
      </Card>
    </div>
  );
}
