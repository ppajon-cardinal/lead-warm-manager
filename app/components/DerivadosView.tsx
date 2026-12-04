"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  getMarketingRoiOverview,
  type MarketingLeadWithUrl,
} from "@/app/actions/marketing-roi";
import { type LeadSource } from "@/types/database";
import { MarketingLeadsPanel } from "@/app/components/MarketingLeadsPanel";
import { Loader2 } from "lucide-react";

export interface DerivadosViewProps {
  sources: LeadSource[];
  onOpenConversation?: (leadId: string) => void;
  initialLeads?: MarketingLeadWithUrl[];
}

export function DerivadosView({
  sources,
  onOpenConversation,
  initialLeads,
}: DerivadosViewProps) {
  const [leads, setLeads] = useState<MarketingLeadWithUrl[]>(
    initialLeads || []
  );
  const [isLoading, setIsLoading] = useState(!initialLeads);

  const loadLeads = useCallback(async () => {
    if (initialLeads) return;
    setIsLoading(true);
    try {
      const res = await getMarketingRoiOverview({});
      setLeads(res.marketingLeads);
    } finally {
      setIsLoading(false);
    }
  }, [initialLeads]);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  if (isLoading) {
    return (
      <div className="max-w-[1320px] mx-auto flex items-center justify-center gap-2 py-12 text-[13px] leading-[18px] text-ink-muted">
        <Loader2
          className="w-4 h-4 animate-spin text-brand-ink"
          strokeWidth={1.9}
          aria-hidden="true"
        />
        <span>Cargando leads derivados a comercial…</span>
      </div>
    );
  }

  return (
    <div className="max-w-[1320px] mx-auto">
      <MarketingLeadsPanel
        leads={leads}
        sources={sources}
        onRefresh={loadLeads}
        onOpenConversation={onOpenConversation}
      />
    </div>
  );
}
