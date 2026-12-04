"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  getMarketingRoiOverview,
  type MarketingRoiFilters,
  type MarketingRoiOverviewData,
} from "@/app/actions/marketing-roi";
import { type LeadSource } from "@/types/database";
import { type NavTab } from "@/app/components/Navbar";
import { MarketingRoiDashboardPanel } from "@/app/components/MarketingRoiDashboardPanel";
import { MarketingInvestmentsPanel } from "@/app/components/MarketingInvestmentsPanel";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export type ResultadosSubTab = "summary" | "investments";

export interface ResultadosViewProps {
  sources: LeadSource[];
  onNavigate?: (tab: NavTab) => void;
  initialSubTab?: ResultadosSubTab;
  initialOverview?: MarketingRoiOverviewData | null;
}

export function ResultadosView({
  sources,
  onNavigate,
  initialSubTab = "summary",
  initialOverview = null,
}: ResultadosViewProps) {
  const [subTab, setSubTab] = useState<ResultadosSubTab>(initialSubTab);
  const [filters, setFilters] = useState<MarketingRoiFilters>({});
  const [overview, setOverview] = useState<MarketingRoiOverviewData | null>(
    initialOverview
  );
  const [isLoading, setIsLoading] = useState(!initialOverview);

  const loadOverview = useCallback(async () => {
    if (initialOverview) return;
    setIsLoading(true);
    try {
      const res = await getMarketingRoiOverview(filters);
      setOverview(res);
    } finally {
      setIsLoading(false);
    }
  }, [filters, initialOverview]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5 max-w-[680px]">
          <div className="type-overline text-ink-subtle">Comercial</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Resultados
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Cuánto invertís, cuántos leads llegan a comercial y cuánto se vende.
            Todo en USD.
          </p>
        </div>

        <nav aria-label="Secciones de Resultados" className="page-tabs">
          <button
            type="button"
            aria-current={subTab === "summary" ? "page" : undefined}
            onClick={() => setSubTab("summary")}
            className={cn(
              "page-tab",
              subTab === "summary" && "page-tab-active"
            )}
          >
            Resumen
          </button>
          <button
            type="button"
            aria-current={subTab === "investments" ? "page" : undefined}
            onClick={() => setSubTab("investments")}
            className={cn(
              "page-tab",
              subTab === "investments" && "page-tab-active"
            )}
          >
            Inversión
          </button>
        </nav>
      </header>

      {isLoading || !overview ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[13px] leading-[18px] text-ink-muted">
          <Loader2
            className="w-4 h-4 animate-spin text-brand-ink"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>Calculando resultados e inversiones…</span>
        </div>
      ) : subTab === "summary" ? (
        <MarketingRoiDashboardPanel
          overview={overview}
          sources={sources}
          filters={filters}
          onChangeFilters={setFilters}
          onRefresh={loadOverview}
          onOpenInvestments={() => setSubTab("investments")}
          onOpenDerivados={
            onNavigate ? () => onNavigate("derivados") : undefined
          }
        />
      ) : (
        <MarketingInvestmentsPanel
          investments={overview.investments}
          sources={sources}
          onRefresh={loadOverview}
        />
      )}
    </div>
  );
}
