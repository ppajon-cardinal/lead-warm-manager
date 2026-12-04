"use server";

import { query, withTransaction } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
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
 * Inserta un lote de leads validados en PostgreSQL con:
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
    await requireAuth(["admin", "operator"]);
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
    const allEmails = Array.from(
      new Set(leads.map((l) => l.email.toLowerCase().trim()))
    );
    for (const emailChunk of chunkArray(allEmails, 1000)) {
      const { rows: suppressedRows } = await query<{ email: string }>(
        "SELECT email FROM suppression_list WHERE email = ANY($1::text[])",
        [emailChunk]
      );
      for (const r of suppressedRows) {
        suppressedSet.add(r.email.toLowerCase().trim());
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
    let mxMap = new Map<
      string,
      { domain: string; valid: boolean; mxHost?: string; error?: string }
    >();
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

    // 3-6. Guardar lote, empresas y leads en transacción PostgreSQL
    const txResult = await withTransaction(async (client) => {
      const { rows: batchRows } = await client.query<{ id: string }>(
        `INSERT INTO import_batches
           (source_id, name, filename, total_rows, valid_rows, mx_valid_rows, mx_invalid_rows, suppressed_rows, duplicate_rows)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          sourceId || null,
          batchName?.trim() || filename || `Importación ${new Date().toLocaleDateString()}`,
          filename || null,
          totalRawRows,
          leadsReady.length,
          mxValidCount,
          mxInvalidCount,
          suppressedCount,
          duplicateRows,
        ]
      );
      const batchId = batchRows[0]?.id;

      if (leadsReady.length === 0) {
        return { batchId, insertedCount: 0, createdCompaniesCount: 0 };
      }

      // Identificar empresas únicas y crear las nuevas por chunks
      const companyMap = new Map<
        string,
        { originalName: string; website?: string; country?: string }
      >();
      for (const l of leadsReady) {
        const name = (l.company_name || "").trim();
        const key = name.toLowerCase();
        if (name && !companyMap.has(key)) {
          companyMap.set(key, {
            originalName: name,
            website: l.company_website?.trim() || undefined,
            country: l.company_country?.trim() || undefined,
          });
        }
      }

      const companyNameToId = new Map<string, string>();
      let createdCompaniesCount = 0;

      if (companyMap.size > 0) {
        const { rows: existingCompanies } = await client.query<{ id: string; name: string }>(
          "SELECT id, name FROM companies"
        );
        for (const c of existingCompanies) {
          companyNameToId.set(c.name.toLowerCase().trim(), c.id);
        }

        const companiesToInsert: { name: string; website: string | null; country: string | null }[] = [];
        for (const [lowerName, info] of companyMap.entries()) {
          if (!companyNameToId.has(lowerName)) {
            companiesToInsert.push({
              name: info.originalName,
              website: info.website || null,
              country: info.country || null,
            });
          }
        }

        for (const compChunk of chunkArray(companiesToInsert, CHUNK_SIZE)) {
          const valuesPlaceholders: string[] = [];
          const params: any[] = [];
          compChunk.forEach((comp, idx) => {
            const base = idx * 3;
            valuesPlaceholders.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
            params.push(comp.name, comp.website, comp.country);
          });

          const { rows: insertedCompanies } = await client.query<{ id: string; name: string }>(
            `INSERT INTO companies (name, website, country)
             VALUES ${valuesPlaceholders.join(", ")}
             RETURNING id, name`,
            params
          );

          createdCompaniesCount += insertedCompanies.length;
          for (const c of insertedCompanies) {
            companyNameToId.set(c.name.toLowerCase().trim(), c.id);
          }
        }
      }

      // Deduplicar por email dentro del lote para evitar conflictos en un mismo INSERT ... ON CONFLICT
      const dedupedLeadsMap = new Map<string, (typeof leadsReady)[number]>();
      for (const l of leadsReady) {
        dedupedLeadsMap.set(l.email.toLowerCase().trim(), l);
      }

      const leadsToUpsert = Array.from(dedupedLeadsMap.values()).map((l) => {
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
          metadata: JSON.stringify(l.metadata || {}),
          notes: l.notes || null,
          company_id: companyId,
        };
      });

      let insertedCount = 0;
      const upsertedLeadIds: string[] = [];
      const COLS_PER_ROW = 17;

      for (const leadChunk of chunkArray(leadsToUpsert, CHUNK_SIZE)) {
        const valuesPlaceholders: string[] = [];
        const params: any[] = [];

        leadChunk.forEach((item, idx) => {
          const b = idx * COLS_PER_ROW;
          valuesPlaceholders.push(
            `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}::text[], $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}::uuid, $${b + 14}::uuid, $${b + 15}::jsonb, $${b + 16}, $${b + 17}::uuid)`
          );
          params.push(
            item.first_name,
            item.last_name,
            item.email,
            item.phone,
            item.instagram_handle,
            item.linkedin_url,
            item.preferred_language,
            item.interests,
            item.status,
            item.validation_status,
            item.relevance_tier,
            item.relevance_reason,
            item.source_id,
            item.import_batch_id,
            item.metadata,
            item.notes,
            item.company_id
          );
        });

        const { rows: upsertedRows } = await client.query<{ id: string }>(
          `INSERT INTO leads (
             first_name, last_name, email, phone, instagram_handle, linkedin_url,
             preferred_language, interests, status, validation_status, relevance_tier,
             relevance_reason, source_id, import_batch_id, metadata, notes, company_id
           )
           VALUES ${valuesPlaceholders.join(", ")}
           ON CONFLICT (email) DO UPDATE SET
             first_name = EXCLUDED.first_name,
             last_name = EXCLUDED.last_name,
             phone = EXCLUDED.phone,
             instagram_handle = EXCLUDED.instagram_handle,
             linkedin_url = EXCLUDED.linkedin_url,
             preferred_language = EXCLUDED.preferred_language,
             interests = EXCLUDED.interests,
             status = EXCLUDED.status,
             validation_status = EXCLUDED.validation_status,
             relevance_tier = EXCLUDED.relevance_tier,
             relevance_reason = EXCLUDED.relevance_reason,
             source_id = EXCLUDED.source_id,
             import_batch_id = EXCLUDED.import_batch_id,
             metadata = EXCLUDED.metadata,
             notes = EXCLUDED.notes,
             company_id = EXCLUDED.company_id,
             updated_at = now()
           RETURNING id`,
          params
        );

        insertedCount += upsertedRows.length;
        for (const r of upsertedRows) {
          upsertedLeadIds.push(r.id);
        }
      }

      return { batchId, insertedCount, createdCompaniesCount, leadIds: upsertedLeadIds };
    });

    return {
      success: true,
      batchId: txResult.batchId,
      leadIds: txResult.leadIds,
      insertedCount: txResult.insertedCount,
      updatedCount: 0,
      skippedCount,
      suppressedCount,
      mxValidCount,
      mxInvalidCount,
      createdCompaniesCount: txResult.createdCompaniesCount,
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

export interface PreImportValidationSummary {
  suppressedEmails: string[];
  existingEmails: Record<string, string>;
  invalidMxEmails: string[];
}

/**
 * Evalúa antes de guardar qué correos de un archivo CSV están en lista de bajas/supresión,
 * cuáles ya existen en la tabla leads y cuáles carecen de registros MX válidos.
 */
export async function previewImportEmailsValidation(
  emails: string[],
  options: { verifyMx?: boolean } = {}
): Promise<PreImportValidationSummary> {
  try {
    await requireAuth();
    const cleanEmails = Array.from(
      new Set(
        (emails || [])
          .map((e) => (e || "").toLowerCase().trim())
          .filter((e) => e.includes("@"))
      )
    );

    if (cleanEmails.length === 0) {
      return {
        suppressedEmails: [],
        existingEmails: {},
        invalidMxEmails: [],
      };
    }

    const suppressedSet = new Set<string>();
    const existingEmails: Record<string, string> = {};

    for (const chunk of chunkArray(cleanEmails, 1000)) {
      const [supRes, existingRes] = await Promise.all([
        query<{ email: string }>(
          "SELECT email FROM suppression_list WHERE email = ANY($1::text[])",
          [chunk]
        ),
        query<{ id: string; email: string; status: string }>(
          "SELECT id, email, status FROM leads WHERE email = ANY($1::text[])",
          [chunk]
        ),
      ]);

      for (const row of supRes.rows) {
        suppressedSet.add(row.email.toLowerCase().trim());
      }

      for (const row of existingRes.rows) {
        const em = row.email.toLowerCase().trim();
        if (row.status === "unsubscribed" || row.status === "bounced") {
          suppressedSet.add(em);
        } else if (!suppressedSet.has(em)) {
          existingEmails[em] = row.id;
        }
      }
    }

    const invalidMxEmails: string[] = [];
    if (options.verifyMx !== false) {
      const candidatesForMx = cleanEmails.filter(
        (em) => !suppressedSet.has(em) && !existingEmails[em]
      );
      if (candidatesForMx.length > 0) {
        const mxMap = await verifyEmailsBatchMx(candidatesForMx);
        for (const em of candidatesForMx) {
          const domain = em.split("@")[1] || "";
          const mx = mxMap.get(domain);
          if (mx && !mx.valid) {
            invalidMxEmails.push(em);
          }
        }
      }
    }

    return {
      suppressedEmails: Array.from(suppressedSet),
      existingEmails,
      invalidMxEmails,
    };
  } catch (err) {
    console.error("[Leads] Error en previewImportEmailsValidation:", err);
    return {
      suppressedEmails: [],
      existingEmails: {},
      invalidMxEmails: [],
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
    await requireAuth();
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters?.status && filters.status !== "all") {
      params.push(filters.status);
      conditions.push(`l.status = $${params.length}`);
    }
    if (filters?.language && filters.language !== "all") {
      params.push(filters.language);
      conditions.push(`l.preferred_language = $${params.length}`);
    }
    if (filters?.sourceId && filters.sourceId !== "all") {
      params.push(filters.sourceId);
      conditions.push(`l.source_id = $${params.length}`);
    }
    if (filters?.relevanceTier && filters.relevanceTier !== "all") {
      params.push(filters.relevanceTier);
      conditions.push(`l.relevance_tier = $${params.length}`);
    }
    if (filters?.search && filters.search.trim()) {
      params.push(`%${filters.search.trim()}%`);
      const idx = params.length;
      conditions.push(
        `(l.first_name ILIKE $${idx} OR l.last_name ILIKE $${idx} OR l.email ILIKE $${idx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const { rows } = await query<any>(
      `SELECT
         l.*,
         CASE WHEN c.id IS NOT NULL THEN to_jsonb(c.*) ELSE NULL END AS company,
         CASE WHEN ls.id IS NOT NULL THEN to_jsonb(ls.*) ELSE NULL END AS source,
         CASE WHEN ib.id IS NOT NULL THEN jsonb_build_object(
           'id', ib.id,
           'name', ib.name,
           'created_at', ib.created_at
         ) ELSE NULL END AS import_batch,
         CASE WHEN enr.cadence_id IS NOT NULL THEN jsonb_build_object(
           'cadence_id', enr.cadence_id,
           'cadence_name', enr.cadence_name,
           'current_step_order', enr.current_step_order,
           'total_steps', GREATEST(enr.total_steps, 1),
           'step_channel', COALESCE(enr.step_channel, 'email'),
           'next_run_at', enr.next_run_at,
           'last_contacted_at', enr.last_contacted_at
         ) ELSE NULL END AS enrollment_info
       FROM leads l
       LEFT JOIN companies c ON c.id = l.company_id
       LEFT JOIN lead_sources ls ON ls.id = l.source_id
       LEFT JOIN import_batches ib ON ib.id = l.import_batch_id
       LEFT JOIN LATERAL (
         SELECT
           ce.cadence_id,
           ce.current_step_order,
           ce.next_run_at,
           ce.last_contacted_at,
           cad.name AS cadence_name,
           (SELECT COUNT(*)::int FROM cadence_steps cs WHERE cs.cadence_id = ce.cadence_id) AS total_steps,
           (SELECT cs.channel FROM cadence_steps cs WHERE cs.cadence_id = ce.cadence_id AND cs.step_order = ce.current_step_order LIMIT 1) AS step_channel
         FROM cadence_enrollments ce
         JOIN cadences cad ON cad.id = ce.cadence_id
         WHERE ce.lead_id = l.id
         ORDER BY (ce.status = 'active') DESC, ce.updated_at DESC
         LIMIT 1
       ) enr ON true
       ${whereClause}
       ORDER BY l.created_at DESC
       LIMIT 2000`,
      params
    );

    return rows.map((item) => ({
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
      company: item.company ?? undefined,
      source: item.source ?? undefined,
      import_batch: item.import_batch ?? undefined,
      enrollment: item.enrollment_info ?? undefined,
    }));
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
    await requireAuth(["admin", "operator"]);
    await query(
      "UPDATE leads SET status = $1, updated_at = now() WHERE id = $2",
      [newStatus, leadId]
    );

    // Si marcó como respondió, rebotado o dado de baja, pausar secuencia activa
    if (["replied", "bounced", "unsubscribed"].includes(newStatus)) {
      const enrollStatus =
        newStatus === "replied"
          ? "replied"
          : newStatus === "bounced"
            ? "bounced"
            : "paused";

      await query(
        `UPDATE cadence_enrollments
         SET status = $1, updated_at = now()
         WHERE lead_id = $2 AND status = 'active'`,
        [enrollStatus, leadId]
      );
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
    await requireAuth(["admin", "operator"]);
    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO cadence_enrollments (lead_id, cadence_id, current_step_order, status, next_run_at)
         VALUES ($1, $2, 1, 'active', now())
         ON CONFLICT (lead_id, cadence_id) DO UPDATE SET
           current_step_order = 1,
           status = 'active',
           next_run_at = now(),
           updated_at = now()`,
        [leadId, cadenceId]
      );

      await client.query(
        "UPDATE leads SET status = 'in_sequence', updated_at = now() WHERE id = $1",
        [leadId]
      );
    });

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
    await requireAuth(["admin", "operator"]);
    if (!leadIds.length || !cadenceId) {
      return { success: false, enrolledCount: 0, skippedCount: 0, error: "Selección vacía." };
    }

    const { rows: leadsData } = await query<{
      id: string;
      status: string;
      validation_status: string;
    }>(
      "SELECT id, status, validation_status FROM leads WHERE id = ANY($1::uuid[])",
      [leadIds]
    );

    const eligibleIds: string[] = [];
    let skippedCount = 0;

    for (const l of leadsData) {
      const blockedStatus = ["bounced", "unsubscribed", "replied"].includes(l.status);
      const blockedValidation = ["invalid_mx", "role_blocked", "suppressed"].includes(
        l.validation_status
      );
      if (blockedStatus || blockedValidation) {
        skippedCount++;
      } else {
        eligibleIds.push(l.id);
      }
    }

    if (eligibleIds.length === 0) {
      return {
        success: true,
        enrolledCount: 0,
        skippedCount,
      };
    }

    await withTransaction(async (client) => {
      for (const idChunk of chunkArray(eligibleIds, CHUNK_SIZE)) {
        await client.query(
          `INSERT INTO cadence_enrollments (lead_id, cadence_id, current_step_order, status, next_run_at)
           SELECT unnest($1::uuid[]), $2::uuid, 1, 'active', now()
           ON CONFLICT (lead_id, cadence_id) DO UPDATE SET
             current_step_order = 1,
             status = 'active',
             next_run_at = now(),
             updated_at = now()`,
          [idChunk, cadenceId]
        );

        await client.query(
          "UPDATE leads SET status = 'in_sequence', updated_at = now() WHERE id = ANY($1::uuid[])",
          [idChunk]
        );
      }
    });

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
    await requireAuth(["admin", "operator"]);
    if (!leadIds.length) return { success: true, updatedCount: 0 };

    await withTransaction(async (client) => {
      for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
        await client.query(
          "UPDATE leads SET status = $1, updated_at = now() WHERE id = ANY($2::uuid[])",
          [newStatus, idChunk]
        );

        if (["replied", "bounced", "unsubscribed"].includes(newStatus)) {
          const enrollStatus =
            newStatus === "replied"
              ? "replied"
              : newStatus === "bounced"
                ? "bounced"
                : "paused";

          await client.query(
            `UPDATE cadence_enrollments
             SET status = $1, updated_at = now()
             WHERE lead_id = ANY($2::uuid[]) AND status = 'active'`,
            [enrollStatus, idChunk]
          );
        }
      }
    });

    return { success: true, updatedCount: leadIds.length };
  } catch (err: any) {
    return { success: false, updatedCount: 0, error: err?.message || "Error al actualizar lote." };
  }
}

export async function bulkAssignLeadsToSource(
  leadIds: string[],
  sourceId: string | null
): Promise<{ success: boolean; updatedCount: number; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    if (!leadIds.length) return { success: true, updatedCount: 0 };

    for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
      await query(
        "UPDATE leads SET source_id = $1::uuid, updated_at = now() WHERE id = ANY($2::uuid[])",
        [sourceId || null, idChunk]
      );
    }

    return { success: true, updatedCount: leadIds.length };
  } catch (err: any) {
    return {
      success: false,
      updatedCount: 0,
      error: err?.message || "Error al asignar base.",
    };
  }
}

export async function bulkDeleteLeads(
  leadIds: string[]
): Promise<{ success: boolean; deletedCount: number; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    if (!leadIds.length) return { success: true, deletedCount: 0 };

    for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
      await query("DELETE FROM leads WHERE id = ANY($1::uuid[])", [idChunk]);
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
    await requireAuth(["admin", "operator"]);
    if (!leadIds.length) return { success: true, suppressedCount: 0 };

    const { rows: leadsData } = await query<{ id: string; email: string }>(
      "SELECT id, email FROM leads WHERE id = ANY($1::uuid[])",
      [leadIds]
    );

    if (!leadsData.length) {
      return { success: false, suppressedCount: 0, error: "No se pudieron obtener leads." };
    }

    const emails = Array.from(
      new Set(leadsData.map((l) => l.email.toLowerCase().trim()))
    );

    const targetStatus: LeadStatus =
      reason === "bounced"
        ? "bounced"
        : reason === "unsubscribed"
          ? "unsubscribed"
          : "unresponsive";

    await withTransaction(async (client) => {
      for (const emailChunk of chunkArray(emails, CHUNK_SIZE)) {
        await client.query(
          `INSERT INTO suppression_list (email, reason, source_note)
           SELECT unnest($1::text[]), $2, 'Marcado desde tabla de contactos'
           ON CONFLICT (email) DO UPDATE SET
             reason = EXCLUDED.reason,
             source_note = EXCLUDED.source_note`,
          [emailChunk, reason]
        );
      }

      for (const idChunk of chunkArray(leadIds, CHUNK_SIZE)) {
        await client.query(
          `UPDATE leads
           SET status = $1, validation_status = 'suppressed', updated_at = now()
           WHERE id = ANY($2::uuid[])`,
          [targetStatus, idChunk]
        );

        await client.query(
          `UPDATE cadence_enrollments
           SET status = 'paused', updated_at = now()
           WHERE lead_id = ANY($1::uuid[]) AND status = 'active'`,
          [idChunk]
        );
      }
    });

    return { success: true, suppressedCount: emails.length };
  } catch (err: any) {
    return { success: false, suppressedCount: 0, error: err?.message || "Error al suprimir leads." };
  }
}

export async function advanceLeadStep(
  leadId: string,
  newStepOrder: number
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query(
      `UPDATE cadence_enrollments
       SET current_step_order = $1, last_contacted_at = now(), updated_at = now()
       WHERE lead_id = $2`,
      [newStepOrder, leadId]
    );
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al avanzar paso" };
  }
}

export async function deleteLead(leadId: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query("DELETE FROM leads WHERE id = $1", [leadId]);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar lead" };
  }
}

export async function createLead(
  formData: LeadFormData
): Promise<{ success: boolean; data?: Lead; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const email = formData.email?.trim().toLowerCase();
    if (!email) {
      return { success: false, error: "El correo electrónico es obligatorio." };
    }

    const newLead = await withTransaction(async (client) => {
      let companyId: string | null = null;
      const companyName = formData.company_name?.trim();
      if (companyName) {
        const { rows: existingComp } = await client.query<{ id: string }>(
          "SELECT id FROM companies WHERE LOWER(name) = LOWER($1) LIMIT 1",
          [companyName]
        );

        if (existingComp[0]) {
          companyId = existingComp[0].id;
        } else {
          const { rows: newComp } = await client.query<{ id: string }>(
            `INSERT INTO companies (name, website, country)
             VALUES ($1, $2, $3)
             RETURNING id`,
            [
              companyName,
              formData.company_website?.trim() || null,
              formData.company_country?.trim() || null,
            ]
          );
          if (newComp[0]) companyId = newComp[0].id;
        }
      }

      const initialStatus = formData.cadence_id ? "in_sequence" : formData.status || "new";

      const { rows: insertedRows } = await client.query<{ id: string }>(
        `INSERT INTO leads (
           email, first_name, last_name, company_id, linkedin_url,
           preferred_language, interests, status, notes, phone, instagram_handle, source_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9, $10, $11, $12)
         RETURNING id`,
        [
          email,
          formData.first_name?.trim() || "",
          formData.last_name?.trim() || null,
          companyId,
          formData.linkedin_url?.trim() || null,
          formData.preferred_language || "en",
          formData.interests || [],
          initialStatus,
          formData.notes?.trim() || null,
          formData.phone?.trim() || null,
          formData.instagram_handle?.trim().replace(/^@+/, "") || null,
          formData.source_id || null,
        ]
      );
      const newLeadId = insertedRows[0].id;

      if (formData.cadence_id) {
        await client.query(
          `INSERT INTO cadence_enrollments (lead_id, cadence_id, current_step_order, status, next_run_at)
           VALUES ($1, $2, 1, 'active', now())`,
          [newLeadId, formData.cadence_id]
        );
      }

      const { rows: fullLeadRows } = await client.query<Lead>(
        `SELECT l.*,
                CASE WHEN c.id IS NOT NULL THEN to_jsonb(c.*) ELSE NULL END AS company
         FROM leads l
         LEFT JOIN companies c ON c.id = l.company_id
         WHERE l.id = $1`,
        [newLeadId]
      );
      return fullLeadRows[0];
    });

    return { success: true, data: newLead };
  } catch (err: any) {
    if (err?.code === "23505") {
      return { success: false, error: "Ya existe un contacto registrado con este correo." };
    }
    return { success: false, error: err?.message || "Error al crear contacto." };
  }
}

export async function updateLead(
  leadId: string,
  formData: LeadFormData
): Promise<{ success: boolean; data?: Lead; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const email = formData.email?.trim().toLowerCase();
    if (!email) {
      return { success: false, error: "El correo electrónico es obligatorio." };
    }

    const updatedLead = await withTransaction(async (client) => {
      let companyId: string | null = null;
      const companyName = formData.company_name?.trim();
      if (companyName) {
        const { rows: existingComp } = await client.query<{ id: string }>(
          "SELECT id FROM companies WHERE LOWER(name) = LOWER($1) LIMIT 1",
          [companyName]
        );

        if (existingComp[0]) {
          companyId = existingComp[0].id;
          await client.query(
            `UPDATE companies
             SET country = COALESCE($1, country),
                 website = COALESCE($2, website),
                 updated_at = now()
             WHERE id = $3`,
            [
              formData.company_country?.trim() || null,
              formData.company_website?.trim() || null,
              companyId,
            ]
          );
        } else {
          const { rows: newComp } = await client.query<{ id: string }>(
            `INSERT INTO companies (name, website, country)
             VALUES ($1, $2, $3)
             RETURNING id`,
            [
              companyName,
              formData.company_website?.trim() || null,
              formData.company_country?.trim() || null,
            ]
          );
          if (newComp[0]) companyId = newComp[0].id;
        }
      }

      const targetStatus = formData.cadence_id ? "in_sequence" : formData.status || null;

      await client.query(
        `UPDATE leads
         SET email = $1,
             first_name = $2,
             last_name = $3,
             linkedin_url = $4,
             preferred_language = $5,
             interests = $6::text[],
             notes = $7,
             company_id = COALESCE($8, company_id),
             status = COALESCE($9, status),
             phone = $10,
             instagram_handle = $11,
             source_id = CASE WHEN $12::boolean THEN $13::uuid ELSE source_id END,
             updated_at = now()
         WHERE id = $14`,
        [
          email,
          formData.first_name?.trim() || "",
          formData.last_name?.trim() || null,
          formData.linkedin_url?.trim() || null,
          formData.preferred_language || "en",
          formData.interests || [],
          formData.notes?.trim() || null,
          companyId,
          targetStatus,
          formData.phone?.trim() || null,
          formData.instagram_handle?.trim().replace(/^@+/, "") || null,
          formData.source_id !== undefined,
          formData.source_id || null,
          leadId,
        ]
      );

      if (formData.cadence_id) {
        await client.query(
          `INSERT INTO cadence_enrollments (lead_id, cadence_id, current_step_order, status, next_run_at)
           VALUES ($1, $2, 1, 'active', now())
           ON CONFLICT (lead_id, cadence_id) DO UPDATE SET
             current_step_order = 1,
             status = 'active',
             next_run_at = now(),
             updated_at = now()`,
          [leadId, formData.cadence_id]
        );
      }

      const { rows: fullLeadRows } = await client.query<Lead>(
        `SELECT l.*,
                CASE WHEN c.id IS NOT NULL THEN to_jsonb(c.*) ELSE NULL END AS company
         FROM leads l
         LEFT JOIN companies c ON c.id = l.company_id
         WHERE l.id = $1`,
        [leadId]
      );
      return fullLeadRows[0];
    });

    return { success: true, data: updatedLead };
  } catch (err: any) {
    if (err?.code === "23505") {
      return { success: false, error: "Ya existe otro contacto registrado con este correo." };
    }
    return { success: false, error: err?.message || "Error al actualizar contacto." };
  }
}
