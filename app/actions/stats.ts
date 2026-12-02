"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { checkDailyEmailQuota } from "@/lib/email-limits";
import { type DashboardStats } from "@/types/database";

export async function getDashboardStats(): Promise<DashboardStats> {
  try {
    await requireAuth();
    const [leadStatsRes, countsRes, quotaRes] = await Promise.all([
      query<{
        total_leads: number;
        new_leads: number;
        in_sequence: number;
        replied: number;
        assigned_to_sales: number;
        added_to_master: number;
        unresponsive: number;
        bounced: number;
        unsubscribed: number;
        mx_valid_leads: number;
        high_relevance_leads: number;
      }>(`
        SELECT
          COUNT(*)::int AS total_leads,
          COUNT(*) FILTER (WHERE status = 'new')::int AS new_leads,
          COUNT(*) FILTER (WHERE status = 'in_sequence')::int AS in_sequence,
          COUNT(*) FILTER (WHERE status = 'replied')::int AS replied,
          COUNT(*) FILTER (WHERE status = 'assigned_to_sales')::int AS assigned_to_sales,
          COUNT(*) FILTER (WHERE status = 'added_to_master')::int AS added_to_master,
          COUNT(*) FILTER (WHERE status = 'unresponsive')::int AS unresponsive,
          COUNT(*) FILTER (WHERE status = 'bounced')::int AS bounced,
          COUNT(*) FILTER (WHERE status = 'unsubscribed')::int AS unsubscribed,
          COUNT(*) FILTER (WHERE validation_status = 'valid_mx')::int AS mx_valid_leads,
          COUNT(*) FILTER (WHERE relevance_tier = 'high')::int AS high_relevance_leads
        FROM leads
      `),
      query<{
        companies_count: number;
        resources_count: number;
        cadences_count: number;
      }>(`
        SELECT
          (SELECT COUNT(*)::int FROM companies) AS companies_count,
          (SELECT COUNT(*)::int FROM resources) AS resources_count,
          (SELECT COUNT(*)::int FROM cadences) AS cadences_count
      `),
      checkDailyEmailQuota(),
    ]);

    const ls = leadStatsRes.rows[0];
    const counts = countsRes.rows[0];

    return {
      totalLeads: ls?.total_leads || 0,
      newLeads: ls?.new_leads || 0,
      inSequence: ls?.in_sequence || 0,
      replied: ls?.replied || 0,
      assignedToSales: ls?.assigned_to_sales || 0,
      addedToMaster: ls?.added_to_master || 0,
      unresponsive: ls?.unresponsive || 0,
      bounced: ls?.bounced || 0,
      unsubscribed: ls?.unsubscribed || 0,
      mxValidLeads: ls?.mx_valid_leads || 0,
      highRelevanceLeads: ls?.high_relevance_leads || 0,
      totalCompanies: counts?.companies_count || 0,
      totalResources: counts?.resources_count || 0,
      totalCadences: counts?.cadences_count || 0,
      quota: {
        canSend: quotaRes.canSend,
        emailsSentToday: quotaRes.emailsSentToday,
        dailyLimit: quotaRes.dailyLimit,
        remainingToday: quotaRes.remainingToday,
      },
    };
  } catch (err) {
    console.error("Error al obtener estadísticas del dashboard:", err);
    return {
      totalLeads: 0,
      newLeads: 0,
      inSequence: 0,
      replied: 0,
      assignedToSales: 0,
      addedToMaster: 0,
      unresponsive: 0,
      bounced: 0,
      unsubscribed: 0,
      mxValidLeads: 0,
      highRelevanceLeads: 0,
      totalCompanies: 0,
      totalResources: 0,
      totalCadences: 0,
      quota: {
        canSend: true,
        emailsSentToday: 0,
        dailyLimit: 30,
        remainingToday: 30,
      },
    };
  }
}
