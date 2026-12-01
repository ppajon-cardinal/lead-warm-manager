"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { checkDailyEmailQuota } from "@/lib/email-limits";
import { type DashboardStats } from "@/types/database";

export async function getDashboardStats(): Promise<DashboardStats> {
  try {
    let leadsRes = await supabaseAdmin
      .from("leads")
      .select("status, validation_status, relevance_tier");

    if (leadsRes.error) {
      // Fallback si la migración 002 aún no se ejecutó
      leadsRes = await supabaseAdmin.from("leads").select("status") as any;
    }

    const [companiesRes, resourcesRes, cadencesRes, quotaRes] = await Promise.all([
      supabaseAdmin.from("companies").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("resources").select("id", { count: "exact", head: true }),
      supabaseAdmin.from("cadences").select("id", { count: "exact", head: true }),
      checkDailyEmailQuota(),
    ]);

    const leads = (leadsRes.data as any[]) || [];
    const totalLeads = leads.length;

    const statusCounts = {
      new: 0,
      in_sequence: 0,
      replied: 0,
      assigned_to_sales: 0,
      added_to_master: 0,
      unresponsive: 0,
      bounced: 0,
      unsubscribed: 0,
    };

    let mxValidLeads = 0;
    let highRelevanceLeads = 0;

    leads.forEach((l) => {
      const s = l.status as keyof typeof statusCounts;
      if (statusCounts[s] !== undefined) {
        statusCounts[s]++;
      }
      if (l.validation_status === "valid_mx") mxValidLeads++;
      if (l.relevance_tier === "high") highRelevanceLeads++;
    });

    return {
      totalLeads,
      newLeads: statusCounts.new,
      inSequence: statusCounts.in_sequence,
      replied: statusCounts.replied,
      assignedToSales: statusCounts.assigned_to_sales,
      addedToMaster: statusCounts.added_to_master,
      unresponsive: statusCounts.unresponsive,
      bounced: statusCounts.bounced,
      unsubscribed: statusCounts.unsubscribed,
      mxValidLeads,
      highRelevanceLeads,
      totalCompanies: companiesRes.count || 0,
      totalResources: resourcesRes.count || 0,
      totalCadences: cadencesRes.count || 0,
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
