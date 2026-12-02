"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { type LeadSource, type ImportBatch } from "@/types/database";

export async function getLeadSources(): Promise<LeadSource[]> {
  try {
    await requireAuth();
    const { rows } = await query<LeadSource>(
      "SELECT * FROM lead_sources ORDER BY name ASC"
    );
    return rows;
  } catch (err) {
    console.error("Error inesperado en getLeadSources:", err);
    return [];
  }
}

export async function createLeadSource(input: {
  name: string;
  description?: string;
  annual_cost_usd?: number;
}): Promise<{ success: boolean; data?: LeadSource; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const name = input.name?.trim();
    if (!name) {
      return { success: false, error: "El nombre de la fuente es obligatorio." };
    }

    const slug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");

    const { rows } = await query<LeadSource>(
      `INSERT INTO lead_sources (slug, name, description, annual_cost_usd)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [slug, name, input.description?.trim() || null, Number(input.annual_cost_usd) || 0]
    );

    return { success: true, data: rows[0] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear la fuente." };
  }
}

export async function getImportBatches(): Promise<ImportBatch[]> {
  try {
    await requireAuth();
    const { rows } = await query<ImportBatch>(
      `SELECT ib.*,
              CASE WHEN ls.id IS NOT NULL THEN to_jsonb(ls.*) ELSE NULL END AS source
       FROM import_batches ib
       LEFT JOIN lead_sources ls ON ls.id = ib.source_id
       ORDER BY ib.created_at DESC
       LIMIT 50`
    );
    return rows;
  } catch (err) {
    console.error("Error inesperado en getImportBatches:", err);
    return [];
  }
}
