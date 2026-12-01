"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { type ValidatedLead } from "@/lib/csv-importer";
import { verifyEmailsBatchMx } from "@/lib/email-validator";
import {
  type Lead,
  type LeadStatus,
  type ImportBatchResult,
  type LeadFormData,
  type SuppressionReason,
} from "@/types/database";

const CHUNK_SIZE = 200;

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export interface ImportBatchOptions {
  sourceId?: string;
  batchName?: string;
  filename?: string;
  totalRawRows?: number;
  duplicateRows?: number;
  verifyMx?: boolean;
  skipInvalidMx?: boolean;
  skipCompetitors?: boolean;
}

/**
 * Inserta un lote de leads validados en Supabase con:
 * - Verificación de suppression_list (blacklist global)
 * - Verificación DNS/MX en servidor por dominio único
 * - Registro de trazabilidad en import_batches
 * - Upsert en lotes (chunking) para soportar miles de filas sin timeout
 */
export async function importLeadsBatch(
  leads: ValidatedLead[],
  options: ImportBatchOptions = {}
): Promise<ImportBatchResult> {
  try {
    if (!leads || leads.length === 0) {
      return {
        success: true,
        insertedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        suppressedCount: 0,
        mxValidCount: 0,
        mxInvalidCount: 0,
        createdCompaniesCount: 0,
      };
    }

    const {
      sourceId,
      batchName,
      filename,
      totalRawRows = leads.length,
      duplicateRows = 0,
      verifyMx = true,
      skipInvalidMx = true,
      skipCompetitors = false,
    } = options;

    // 1. Consultar lista de supresión (blacklist) para no re-importar rebotes/bajas
    const suppressedSet = new Set<string>();
    const allEmails = leads.map((l) => l.email.toLowerCase().trim());
    for (const emailChunk of chunkArray(allEmails, CHUNK_SIZE)) {
      const { data: suppressedRows, error: supErr } = await supabaseAdmin
        .from("suppression_list")
        .select("email")
        .in("email", emailChunk);

      if (!supErr && suppressedRows) {
        suppressedRows.forEach((r) => suppressedSet.add(r.email.toLowerCase().trim()));
      }
    }

    // Filtrar suprimidos y (opcionalmente) competidores
    let suppressedCount = 0;
    let skippedCount = 0;
    const candidateLeads = leads.filter((l) => {
      const email = l.email.toLowerCase().trim();
      if (suppressedSet.has(email)) {
        suppressedCount++;
        return false;
      }
      if (skipCompetitors && l.relevance_tier === "competitor") {
        skippedCount++;
        return false;
      }
      return true;
    });

    // 2. Verificación DNS/MX en servidor (cacheado por dominio único)
    let mxMap = new Map<string, { domain: string; valid: boolean; mxHost?: string; error?: string }>();
    if (verifyMx && candidateLeads.length > 0) {
      mxMap = await verifyEmailsBatchMx(candidateLeads.map((l) => l.email));
    }

    let mxValidCount = 0;
    let mxInvalidCount = 0;

    const leadsReady = candidateLeads
      .map((l) => {
        const domain = l.email.toLowerCase().trim().split("@")[1] || "";
        const mxRes = verifyMx ? mxMap.get(domain) : undefined;
        let validationStatus = l.validation_status || "pending";

        if (verifyMx) {
          if (mxRes?.valid) {
            validationStatus = "valid_mx";
            mxValidCount++;
          } else {
            validationStatus = "invalid_mx";
            mxInvalidCount++;
          }
        }

        return {
          ...l,
          validation_status: validationStatus,
        };
      })
      .filter((l) => {
        if (verifyMx && skipInvalidMx && l.validation_status === "invalid_mx") {
          skippedCount++;
          return false;
        }
        return true;
      });

    // 3. Crear registro de lote en import_batches (si existe la tabla de migración 002)
    let batchId: string | undefined = undefined;
    const { data: batchData, error: batchErr } = await supabaseAdmin
      .from("import_batches")
      .insert([
        {
          source_id: sourceId || null,
          name: batchName?.trim() || filename || `Importación ${new Date().toLocaleDateString()}`,
          filename: filename || null,
          total_rows: totalRawRows,
          valid_rows: leadsReady.length,
          mx_valid_rows: mxValidCount,
          mx_invalid_rows: mxInvalidCount,
          suppressed_rows: suppressedCount,
          duplicate_rows: duplicateRows,
        },
      ])
      .select("id")
      .single();

    if (!batchErr && batchData?.id) {
      batchId = batchData.id;
    }

    if (leadsReady.length === 0) {
      return {
        success: true,
        batchId,
        insertedCount: 0,
        updatedCount: 0,
        skippedCount,
        suppressedCount,
        mxValidCount,
        mxInvalidCount,
        createdCompaniesCount: 0,
      };
    }

    // 4. Identificar empresas únicas y crear las nuevas por chunks
    const companyMap = new Map<string, { originalName: string; website?: string; country?: string }>();
    leadsReady.forEach((l) => {
      const name = (l.company_name || "").trim();
      const key = name.toLowerCase();
      if (name && !companyMap.has(key)) {
        companyMap.set(key, {
          originalName: name,
          website: l.company_website?.trim() || undefined,
          country: l.company_country?.trim() || undefined,
        });
      }
    });

    const companyNameToId = new Map<string, string>();
    let createdCompaniesCount = 0;

    if (companyMap.size > 0) {
      const { data: existingCompanies } = await supabaseAdmin
        .from("companies")
        .select("id, name");

      if (existingCompanies) {
        existingCompanies.forEach((c) => {
          companyNameToId.set(c.name.toLowerCase().trim(), c.id);
        });
      }

      const companiesToInsert: { name: string; website?: string; country?: string }[] = [];
      for (const [lowerName, info] of companyMap.entries()) {
        if (!companyNameToId.has(lowerName)) {
          companiesToInsert.push({
            name: info.originalName,
            website: info.website,
            country: info.country,
          });
        }
      }

      for (const compChunk of chunkArray(companiesToInsert, CHUNK_SIZE)) {
        const { data: insertedCompanies, error: compInsertErr } = await supabaseAdmin
          .from("companies")
          .insert(compChunk)
          .select("id, name");

        if (!compInsertErr && insertedCompanies) {
          createdCompaniesCount += insertedCompanies.length;
          insertedCompanies.forEach((c) => {
            companyNameToId.set(c.name.toLowerCase().trim(), c.id);
          });
        }
      }
    }

    // 5. Preparar payload completo (con campos de migración 002)
    const leadsToUpsert = leadsReady.map((l) => {
      const compName = (l.company_name || "").toLowerCase().trim();
      const companyId = compName ? companyNameToId.get(compName) || null : null;

      return {
        first_name: l.first_name || "",
        last_name: l.last_name || null,
        email: l.email.toLowerCase().trim(),
        phone: l.phone || null,
        instagram_handle: l.instagram_handle || null,
        linkedin_url: l.linkedin_url || null,
        preferred_language: l.preferred_language,
        interests: l.interests || [],
        status: (l.status || "new") as LeadStatus,
        validation_status: l.validation_status || "pending",
        relevance_tier: l.relevance_tier || "unscored",
        relevance_reason: l.relevance_reason || null,
        source_id: sourceId || null,
        import_batch_id: batchId || null,
        metadata: l.metadata || {},
        notes: l.notes || null,
        company_id: companyId,
      };
    });

    // 6. Upsert por chunks de 200 (con fallback si aún no se corrió la migración 002)
    let insertedCount = 0;

    for (const leadChunk of chunkArray(leadsToUpsert, CHUNK_SIZE)) {
      const { data: upsertedData, error: leadsErr } = await supabaseAdmin
        .from("leads")
        .upsert(leadChunk, {
          onConflict: "email",
          ignoreDuplicates: false,
        })
        .select("id");

      if (leadsErr) {
        // Fallback si faltan columnas de migración 002
        if (leadsErr.message?.includes("column") || leadsErr.code === "42703") {
          const legacyChunk = leadChunk.map((item) => ({
            first_name: item.first_name,
            last_name: item.last_name,
            email: item.email,
            linkedin_url: item.linkedin_url,
            preferred_language: item.preferred_language,
            interests: item.interests,
            status: item.status,
            notes: item.notes,
            company_id: item.company_id,
          }));
          const { data: fallbackData, error: fallbackErr } = await supabaseAdmin
            .from("leads")
            .upsert(legacyChunk, { onConflict: "email", ignoreDuplicates: false })
            .select("id");

          if (fallbackErr) {
            return {
              success: false,
              batchId,
              insertedCount,
              updatedCount: 0,
              skippedCount,
              suppressedCount,
              mxValidCount,
              mxInvalidCount,
              createdCompaniesCount,
              error: fallbackErr.message,
            };
          }
          insertedCount += fallbackData?.length || 0;
        } else {
          return {
            success: false,
            batchId,
            insertedCount,
            updatedCount: 0,
            skippedCount,
            suppressedCount,
            mxValidCount,
            mxInvalidCount,
            createdCompaniesCount,
            error: leadsErr.message,
          };
        }
      } else {
        insertedCount += upsertedData?.length || 0;
      }
    }

    return {
      success: true,
      batchId,
      insertedCount,
      updatedCount: 0,
      skippedCount,
      suppressedCount,
      mxValidCount,
      mxInvalidCount,
      createdCompaniesCount,
    };
  } catch (err: any) {
    console.error("Error inesperado en importLeadsBatch:", err);
    return {
      success: false,
      insertedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      suppressedCount: 0,
      mxValidCount: 0,
      mxInvalidCount: 0,
      createdCompaniesCount: 0,
      error: err?.message || "Error al procesar el lote de leads.",
    };
  }
}

/**
 * Obtiene leads con empresa, fuente, lote y secuencia activa.
 */
export async function getLeads(filters?: {
  status?: string;
  language?: string;
  sourceId?: string;
  relevanceTier?: string;
  search?: string;
}): Promise<Lead[]> {
  try {
    const buildQuery = (withExtendedRelations: boolean) => {
      const selectStr = withExtendedRelations
        ? `
          *,
          company:companies(*),
          source:lead_sources(*),
          import_batch:import_batches(id, name, created_at),
          enrollments:cadence_enrollments(
            id,
            cadence_id,
            current_step_order,
            status,
            next_run_at,
            last_contacted_at,
            cadence:cadences(
              name,
              steps:cadence_steps(id, step_order, channel)
            )
          )
        `
        : `
          *,
          company:companies(*),
          enrollments:cadence_enrollments(
            id,
            cadence_id,
            current_step_order,
            status,
            next_run_at,
            last_contacted_at,
            cadence:cadences(
              name,
              steps:cadence_steps(id, step_order, channel)
            )
          )
        `;

      let query = supabaseAdmin
        .from("leads")
        .select(selectStr)
        .order("created_at", { ascending: false })
        .limit(2000);

      if (filters?.status && filters.status !== "all") {
        query = query.eq("status", filters.status);
      }
      if (filters?.language && filters.language !== "all") {
        query = query.eq("preferred_language", filters.language);
      }
      if (withExtendedRelations && filters?.sourceId && filters.sourceId !== "all") {
        query = query.eq("source_id", filters.sourceId);
      }
      if (withExtendedRelations && filters?.relevanceTier && filters.relevanceTier !== "all") {
        query = query.eq("relevance_tier", filters.relevanceTier);
      }
      if (filters?.search && filters.search.trim()) {
        const term = `%${filters.search.trim()}%`;
        query = query.or(`first_name.ilike.${term},last_name.ilike.${term},email.ilike.${term}`);
      }
      return query;
    };

    let { data, error } = await buildQuery(true);
    if (error) {
      // Fallback si la migración 002 aún no se ejecutó en Supabase
      const fallback = await buildQuery(false);
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
      console.error("Error en getLeads:", error);
      return [];
    }

    const formatted: Lead[] = ((data as any[]) || []).map((item) => {
      const activeEnrollment = item.enrollments?.[0];
      let enrollmentInfo = undefined;

      if (activeEnrollment && activeEnrollment.cadence) {
        const steps = activeEnrollment.cadence.steps || [];
        const currentStep = steps.find(
          (s: any) => s.step_order === activeEnrollment.current_step_order
        );

        enrollmentInfo = {
          cadence_id: activeEnrollment.cadence_id,
          cadence_name: activeEnrollment.cadence.name,
          current_step_order: activeEnrollment.current_step_order,
          total_steps: steps.length || 1,
          step_channel: currentStep?.channel || "email",
          next_run_at: activeEnrollment.next_run_at,
          last_contacted_at: activeEnrollment.last_contacted_at,
        };
      }

      return {
        id: item.id,
        company_id: item.company_id,
        source_id: item.source_id ?? null,
        import_batch_id: item.import_batch_id ?? null,
        first_name: item.first_name,
        last_name: item.last_name,
        email: item.email,
        phone: item.phone ?? null,
        instagram_handle: item.instagram_handle ?? null,
        linkedin_url: item.linkedin_url,
        preferred_language: item.preferred_language,
        interests: item.interests || [],
        status: item.status as LeadStatus,
        validation_status: item.validation_status ?? "pending",
        relevance_tier: item.relevance_tier ?? "unscored",
        relevance_reason: item.relevance_reason ?? null,
        brevo_contact_id: item.brevo_contact_id ?? null,
        brevo_synced_at: item.brevo_synced_at ?? null,
        unsubscribed_at: item.unsubscribed_at ?? null,
        replied_at: item.replied_at ?? null,
        metadata: item.metadata ?? {},
        notes: item.notes,
        created_at: item.created_at,
        updated_at: item.updated_at,
        company: item.company,
        source: item.source,
        import_batch: item.import_batch,
        enrollment: enrollmentInfo,
      };
    });

    return formatted;
  } catch (err) {
    console.error("Error inesperado en getLeads:", err);
    return [];
  }
}

export async function updateLeadStatus(
  leadId: string,
  newStatus: LeadStatus
): Promise<{ success: boolean; error?: string }> {
  try {
    const payload: Record<string, unknown> = {
      status: newStatus,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabaseAdmin
      .from("leads")
      .update(payload)
      .eq("id", leadId);

    if (error) {
      return { success: false, error: error.message };
    }

    // Si marcó como respondió, rebotado o dado de baja, pausar secuencia activa
    if (["replied", "bounced", "unsubscribed"].includes(newStatus)) {
      await supabaseAdmin
        .from("cadence_enrollments")
        .update({
          status: newStatus === "replied" ? "replied" : newStatus === "bounced" ? "bounced" : "paused",
          updated_at: new Date().toISOString(),
        })
        .eq("lead_id", leadId)
        .eq("status", "active");
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar estado" };
  }
}

/**
 * Inscribe un lead en una secuencia de calentamiento
 */
export async function enrollLeadInSequence(
  leadId: string,
  cadenceId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error: enrollErr } = await supabaseAdmin
      .from("cadence_enrollments")
      .upsert(
        {
          lead_id: leadId,
          cadence_id: cadenceId,
          current_step_order: 1,
          status: "active",
          next_run_at: new Date().toISOString(),
        },
        { onConflict: "lead_id,cadence_id" }
      );

    if (enrollErr) {
      return { success: false, error: enrollErr.message };
    }

    await supabaseAdmin
      .from("leads")
      .update({ status: "in_sequence", updated_at: new Date().toISOString() })
      .eq("id", leadId);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al inscribir en secuencia" };
  }
}

/**
 * Inscripción masiva en secuencia (protege contra leads rebotados/baja/MX inválido)
 */
export async function bulkEnrollLeadsInSequence(
  leadIds: string[],
  cadenceId: string
): Promise<{ success: boolean; enrolledCount: number; skippedCount: number; error?: string }> {
  try {
    if (!leadIds.length || !cadenceId) {
      return { success: false, enrolledCount: 0, skippedCount: 0, error: "Selección vacía." };
    }

    const { data: leadsData, error: fetchErr } = await supabaseAdmin
      .from("leads")
      .select("id, status, validation_status")
      .in("id", leadIds);

    if (fetchErr) {
      return { success: false, enrolledCount: 0, skippedCount: 0, error: fetchErr.message };
    }

    const eligibleIds: string[] = [];
    let skippedCount = 0;

    (leadsData || []).forEach((l: any) => {
      const blockedStatus = ["bounced", "unsubscribed", "replied"].includes(l.status);
      const blockedValidation = ["invalid_mx", "role_blocked", "suppressed"].includes(l.validation_status);
      if (blockedStatus || blockedValidation) {
        skippedCount++;
      } else {
        eligibleIds.push(l.id);
      }
    });

    if (eligibleIds.length === 0) {
      return {
        success: true,
        enrolledCount: 0,
        skippedCount,
      };
    }

    const nowIso = new Date().toISOString();
    const enrollments = eligibleIds.map((leadId) => ({
      lead_id: leadId,
      cadence_id: cadenceId,
      current_step_order: 1,
      status: "active",
      next_run_at: nowIso,
    }));

    for (const chunk of chunkArray(enrollments, CHUNK_SIZE)) {
      const { error: enrollErr } = await supabaseAdmin
        .from("cadence_enrollments")
        .upsert(chunk, { onConflict: "lead_id,cadence_id" });
      if (enrollErr) {
        return { success: false, enrolledCount: 0, skippedCount, error: enrollErr.message };
      }
    }

    for (const idChunk of chunkArray(eligibleIds, CHUNK_SIZE)) {
      await supabaseAdmin
        .from("leads")
        .update({ status: "in_sequence", updated_at: nowIso })
        .in("id", idChunk);
    }

    return {
      success: true,
      enrolledCount: eligibleIds.length,
      skippedCount,
    };
  } catch (err: any) {
    return {
      success: false,
      enrolledCount: 0,
      skippedCount: 0,
      error: err?.message || "Error en inscripción masiva.",
    };
  }
}

export async function bulkUpdateLeadStatus(
  leadIds: string[],
  newStatus: LeadStatus
): Promise<{ success: boolean; updatedCount: number; error?: string }> {
  try {
    if (!leadIds.length) return { success: true, updatedCount: 0 };
    const nowIso = new Date().toISOString();

    for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
      const { error } = await supabaseAdmin
        .from("leads")
        .update({ status: newStatus, updated_at: nowIso })
        .in("id", idChunk);
      if (error) return { success: false, updatedCount: 0, error: error.message };

      if (["replied", "bounced", "unsubscribed"].includes(newStatus)) {
        await supabaseAdmin
          .from("cadence_enrollments")
          .update({
            status: newStatus === "replied" ? "replied" : newStatus === "bounced" ? "bounced" : "paused",
            updated_at: nowIso,
          })
          .in("lead_id", idChunk)
          .eq("status", "active");
      }
    }

    return { success: true, updatedCount: leadIds.length };
  } catch (err: any) {
    return { success: false, updatedCount: 0, error: err?.message || "Error al actualizar lote." };
  }
}

export async function bulkDeleteLeads(
  leadIds: string[]
): Promise<{ success: boolean; deletedCount: number; error?: string }> {
  try {
    if (!leadIds.length) return { success: true, deletedCount: 0 };

    for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
      const { error } = await supabaseAdmin.from("leads").delete().in("id", idChunk);
      if (error) return { success: false, deletedCount: 0, error: error.message };
    }

    return { success: true, deletedCount: leadIds.length };
  } catch (err: any) {
    return { success: false, deletedCount: 0, error: err?.message || "Error al eliminar lote." };
  }
}

/**
 * Envía leads seleccionados a la lista de supresión (blacklist) para no volver a contactarlos nunca
 */
export async function bulkSuppressLeads(
  leadIds: string[],
  reason: SuppressionReason
): Promise<{ success: boolean; suppressedCount: number; error?: string }> {
  try {
    if (!leadIds.length) return { success: true, suppressedCount: 0 };

    const { data: leadsData, error: fetchErr } = await supabaseAdmin
      .from("leads")
      .select("id, email")
      .in("id", leadIds);

    if (fetchErr || !leadsData) {
      return { success: false, suppressedCount: 0, error: fetchErr?.message || "No se pudieron obtener leads." };
    }

    const entries = leadsData.map((l) => ({
      email: l.email.toLowerCase().trim(),
      reason,
      source_note: "Marcado desde tabla de contactos",
    }));

    const { error: supErr } = await supabaseAdmin
      .from("suppression_list")
      .upsert(entries, { onConflict: "email" });

    if (supErr) {
      return { success: false, suppressedCount: 0, error: supErr.message };
    }

    const targetStatus: LeadStatus =
      reason === "bounced"
        ? "bounced"
        : reason === "unsubscribed"
          ? "unsubscribed"
          : "unresponsive";

    const nowIso = new Date().toISOString();
    for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
      await supabaseAdmin
        .from("leads")
        .update({
          status: targetStatus,
          validation_status: "suppressed",
          updated_at: nowIso,
        })
        .in("id", idChunk);

      await supabaseAdmin
        .from("cadence_enrollments")
        .update({ status: "paused", updated_at: nowIso })
        .in("lead_id", idChunk)
        .eq("status", "active");
    }

    return { success: true, suppressedCount: entries.length };
  } catch (err: any) {
    return { success: false, suppressedCount: 0, error: err?.message || "Error al suprimir leads." };
  }
}

export async function advanceLeadStep(
  leadId: string,
  newStepOrder: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin
      .from("cadence_enrollments")
      .update({
        current_step_order: newStepOrder,
        last_contacted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("lead_id", leadId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al avanzar paso" };
  }
}

export async function deleteLead(leadId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin.from("leads").delete().eq("id", leadId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar lead" };
  }
}

export async function createLead(
  formData: LeadFormData
): Promise<{ success: boolean; data?: Lead; error?: string }> {
  try {
    const email = formData.email?.trim().toLowerCase();
    if (!email) {
      return { success: false, error: "El correo electrónico es obligatorio." };
    }

    let companyId: string | null = null;
    const companyName = formData.company_name?.trim();
    if (companyName) {
      const { data: existingComp } = await supabaseAdmin
        .from("companies")
        .select("id")
        .ilike("name", companyName)
        .limit(1)
        .maybeSingle();

      if (existingComp) {
        companyId = existingComp.id;
      } else {
        const { data: newComp, error: newCompErr } = await supabaseAdmin
          .from("companies")
          .insert([
            {
              name: companyName,
              website: formData.company_website?.trim() || null,
              country: formData.company_country?.trim() || null,
            },
          ])
          .select("id")
          .single();

        if (!newCompErr && newComp) {
          companyId = newComp.id;
        }
      }
    }

    const initialStatus = formData.cadence_id ? "in_sequence" : formData.status || "new";

    const basePayload: Record<string, unknown> = {
      email,
      first_name: formData.first_name?.trim() || "",
      last_name: formData.last_name?.trim() || null,
      company_id: companyId,
      linkedin_url: formData.linkedin_url?.trim() || null,
      preferred_language: formData.preferred_language || "en",
      interests: formData.interests || [],
      status: initialStatus,
      notes: formData.notes?.trim() || null,
    };

    const extendedPayload = {
      ...basePayload,
      phone: formData.phone?.trim() || null,
      instagram_handle: formData.instagram_handle?.trim().replace(/^@+/, "") || null,
      source_id: formData.source_id || null,
    };

    let { data: newLead, error: leadErr } = await supabaseAdmin
      .from("leads")
      .insert([extendedPayload])
      .select("*, company:companies(*)")
      .single();

    if (leadErr && (leadErr.message?.includes("column") || leadErr.code === "42703")) {
      const fallback = await supabaseAdmin
        .from("leads")
        .insert([basePayload])
        .select("*, company:companies(*)")
        .single();
      newLead = fallback.data;
      leadErr = fallback.error;
    }

    if (leadErr) {
      if (leadErr.code === "23505") {
        return { success: false, error: "Ya existe un contacto registrado con este correo." };
      }
      return { success: false, error: leadErr.message };
    }

    if (formData.cadence_id && newLead) {
      await supabaseAdmin.from("cadence_enrollments").insert([
        {
          lead_id: newLead.id,
          cadence_id: formData.cadence_id,
          current_step_order: 1,
          status: "active",
          next_run_at: new Date().toISOString(),
        },
      ]);
    }

    return { success: true, data: newLead as unknown as Lead };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear contacto." };
  }
}

export async function updateLead(
  leadId: string,
  formData: LeadFormData
): Promise<{ success: boolean; data?: Lead; error?: string }> {
  try {
    const email = formData.email?.trim().toLowerCase();
    if (!email) {
      return { success: false, error: "El correo electrónico es obligatorio." };
    }

    let companyId: string | null = null;
    const companyName = formData.company_name?.trim();
    if (companyName) {
      const { data: existingComp } = await supabaseAdmin
        .from("companies")
        .select("id")
        .ilike("name", companyName)
        .limit(1)
        .maybeSingle();

      if (existingComp) {
        companyId = existingComp.id;
        await supabaseAdmin
          .from("companies")
          .update({
            country: formData.company_country?.trim() || undefined,
            website: formData.company_website?.trim() || undefined,
          })
          .eq("id", companyId);
      } else {
        const { data: newComp } = await supabaseAdmin
          .from("companies")
          .insert([
            {
              name: companyName,
              website: formData.company_website?.trim() || null,
              country: formData.company_country?.trim() || null,
            },
          ])
          .select("id")
          .single();

        if (newComp) companyId = newComp.id;
      }
    }

    const updatePayload: Record<string, unknown> = {
      email,
      first_name: formData.first_name?.trim() || "",
      last_name: formData.last_name?.trim() || null,
      linkedin_url: formData.linkedin_url?.trim() || null,
      preferred_language: formData.preferred_language || "en",
      interests: formData.interests || [],
      notes: formData.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    if (companyId !== null) updatePayload.company_id = companyId;
    if (formData.status) updatePayload.status = formData.status;

    const extendedPayload: Record<string, unknown> = {
      ...updatePayload,
      phone: formData.phone?.trim() || null,
      instagram_handle: formData.instagram_handle?.trim().replace(/^@+/, "") || null,
    };
    if (formData.source_id !== undefined) {
      extendedPayload.source_id = formData.source_id || null;
    }

    let { data: updatedLead, error: updateErr } = await supabaseAdmin
      .from("leads")
      .update(extendedPayload)
      .eq("id", leadId)
      .select("*, company:companies(*)")
      .single();

    if (updateErr && (updateErr.message?.includes("column") || updateErr.code === "42703")) {
      const fallback = await supabaseAdmin
        .from("leads")
        .update(updatePayload)
        .eq("id", leadId)
        .select("*, company:companies(*)")
        .single();
      updatedLead = fallback.data;
      updateErr = fallback.error;
    }

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    if (formData.cadence_id) {
      await supabaseAdmin.from("cadence_enrollments").upsert(
        {
          lead_id: leadId,
          cadence_id: formData.cadence_id,
          current_step_order: 1,
          status: "active",
          next_run_at: new Date().toISOString(),
        },
        { onConflict: "lead_id,cadence_id" }
      );
      await supabaseAdmin
        .from("leads")
        .update({ status: "in_sequence" })
        .eq("id", leadId);
    }

    return { success: true, data: updatedLead as unknown as Lead };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar contacto." };
  }
}
