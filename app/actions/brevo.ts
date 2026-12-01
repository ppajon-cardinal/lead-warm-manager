"use server";

import { supabaseAdmin } from "@/lib/supabase";
import {
  fetchBrevoLists,
  upsertBrevoContact,
  isBrevoConfigured,
  type BrevoList,
} from "@/lib/brevo";

export async function getBrevoStatusAndLists(): Promise<{
  configured: boolean;
  defaultListId: number | null;
  lists: BrevoList[];
  error?: string;
}> {
  const configured = isBrevoConfigured();
  const defaultListRaw = process.env.BREVO_DEFAULT_LIST_ID;
  const defaultListId = defaultListRaw ? parseInt(defaultListRaw, 10) || null : null;

  if (!configured) {
    return {
      configured: false,
      defaultListId,
      lists: [],
      error: "Configurá BREVO_API_KEY en tus variables de entorno para activar el envío a Brevo.",
    };
  }

  const res = await fetchBrevoLists();
  return {
    configured: true,
    defaultListId,
    lists: res.lists,
    error: res.ok ? undefined : res.error,
  };
}

export interface SyncBrevoResult {
  success: boolean;
  syncedCount: number;
  skippedCount: number;
  failedCount: number;
  errors: string[];
}

/**
 * Envía leads ya depurados/calentados a una lista de Brevo.
 * Bloquea estrictamente cualquier lead rebotado, dado de baja, MX inválido o en blacklist
 * para proteger la reputación de tu base maestra en Brevo.
 */
export async function syncLeadsToBrevo(
  leadIds: string[],
  listId: number
): Promise<SyncBrevoResult> {
  if (!isBrevoConfigured()) {
    return {
      success: false,
      syncedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      errors: ["BREVO_API_KEY no está configurada."],
    };
  }

  if (!leadIds.length || !listId) {
    return {
      success: false,
      syncedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      errors: ["Seleccioná al menos un contacto y una lista destino en Brevo."],
    };
  }

  try {
    // 1. Obtener datos completos de los leads seleccionados
    const { data: leadsData, error: leadsErr } = await supabaseAdmin
      .from("leads")
      .select("*, company:companies(*), source:lead_sources(name)")
      .in("id", leadIds);

    if (leadsErr || !leadsData) {
      return {
        success: false,
        syncedCount: 0,
        skippedCount: 0,
        failedCount: 0,
        errors: [leadsErr?.message || "No se pudieron obtener los leads seleccionados."],
      };
    }

    // 2. Cruzar contra suppression_list (doble seguridad)
    const emails = leadsData.map((l: any) => l.email.toLowerCase().trim());
    const { data: suppressedRows } = await supabaseAdmin
      .from("suppression_list")
      .select("email")
      .in("email", emails);
    const suppressedSet = new Set(
      (suppressedRows || []).map((r: any) => r.email.toLowerCase().trim())
    );

    let syncedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const errors: string[] = [];
    const nowIso = new Date().toISOString();

    for (const lead of leadsData as any[]) {
      const email = lead.email.toLowerCase().trim();
      const blockedStatus = ["bounced", "unsubscribed"].includes(lead.status);
      const blockedValidation = ["invalid_mx", "role_blocked", "suppressed"].includes(
        lead.validation_status
      );

      if (blockedStatus || blockedValidation || suppressedSet.has(email)) {
        skippedCount++;
        continue;
      }

      const brevoRes = await upsertBrevoContact({
        email,
        listIds: [listId],
        attributes: {
          FIRSTNAME: lead.first_name || "",
          LASTNAME: lead.last_name || "",
          COMPANY: lead.company?.name || "",
          COUNTRY: lead.company?.country || "",
          LANGUAGE: (lead.preferred_language || "en").toUpperCase(),
          SOURCE: lead.source?.name || "Lead Warm Manager",
          INSTAGRAM: lead.instagram_handle ? `@${lead.instagram_handle}` : "",
        },
      });

      if (brevoRes.ok) {
        syncedCount++;
        await supabaseAdmin
          .from("leads")
          .update({
            status: "added_to_master",
            brevo_contact_id: brevoRes.contactId || "synced",
            brevo_synced_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", lead.id);
      } else {
        failedCount++;
        if (errors.length < 5) {
          errors.push(`${email}: ${brevoRes.error}`);
        }
      }
    }

    return {
      success: failedCount === 0 || syncedCount > 0,
      syncedCount,
      skippedCount,
      failedCount,
      errors,
    };
  } catch (err: any) {
    return {
      success: false,
      syncedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      errors: [err?.message || "Error inesperado al sincronizar con Brevo."],
    };
  }
}
