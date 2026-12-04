"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  getAnalyticsDashboard,
  type AnalyticsDashboardData,
} from "@/app/actions/analytics";
import { SendingSchedulePanel } from "@/app/components/SendingSchedulePanel";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export type EnviosSubTab = "health" | "schedule";

export interface EnviosViewProps {
  quota?: {
    emailsSentToday: number;
    dailyLimit: number;
  };
  onSourcesUpdated?: () => void;
  onOpenReplies?: () => void;
  onOpenConversation?: (leadId: string) => void;
  initialSubTab?: EnviosSubTab;
  initialData?: AnalyticsDashboardData | null;
}

export function EnviosView({
  quota,
  onSourcesUpdated,
  onOpenReplies,
  initialSubTab = "health",
  initialData = null,
}: EnviosViewProps) {
  const [subTab, setSubTab] = useState<EnviosSubTab>(initialSubTab);
  const [data, setData] = useState<AnalyticsDashboardData | null>(initialData);
  const [isLoading, setIsLoading] = useState(!initialData);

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

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5 max-w-[680px]">
          <div className="type-overline text-ink-subtle">Automatización</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Envíos
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Si los correos salen bien, a qué hora y con qué límites.
          </p>
        </div>

        <nav aria-label="Secciones de Envíos" className="page-tabs">
          <button
            type="button"
            aria-current={subTab === "health" ? "page" : undefined}
            onClick={() => setSubTab("health")}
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
            onClick={() => setSubTab("schedule")}
            className={cn(
              "page-tab",
              subTab === "schedule" && "page-tab-active"
            )}
          >
            Horarios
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
      ) : subTab === "schedule" ? (
        <SendingSchedulePanel
          warmup={data.warmup}
          sources={data.sources}
          onRefresh={loadDashboard}
          onSourcesUpdated={onSourcesUpdated}
        />
      ) : (
        <div className="text-[14px] text-ink-muted">
          Enviados: {data.deliverability.totalSent} · Tope:{" "}
          {quota?.dailyLimit ?? data.warmup.current_daily_limit}
          {onOpenReplies ? null : null}
        </div>
      )}
    </div>
  );
}
