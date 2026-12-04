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
  use_custom_schedule?: boolean;
  active_days?: number[];
  send_window_start?: string;
  send_window_end?: string;
}): Promise<{ success: boolean; data?: LeadSource; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const name = input.name?.trim();
    if (!name) {
      return { success: false, error: "El nombre de la base / fuente es obligatorio." };
    }

    const slug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");

    const activeDays =
      Array.isArray(input.active_days) && input.active_days.length > 0
        ? input.active_days.filter((d) => d >= 1 && d <= 7)
        : [1, 2, 3, 4, 5];

    const { rows } = await query<LeadSource>(
      `INSERT INTO lead_sources (
         slug, name, description, annual_cost_usd,
         use_custom_schedule, active_days, send_window_start, send_window_end
       )
       VALUES ($1, $2, $3, $4, $5, $6::int[], $7, $8)
       RETURNING *`,
      [
        slug,
        name,
        input.description?.trim() || null,
        Number(input.annual_cost_usd) || 0,
        Boolean(input.use_custom_schedule),
        activeDays,
        input.send_window_start || "09:00",
        input.send_window_end || "18:00",
      ]
    );

    return { success: true, data: rows[0] };
  } catch (err: any) {
    if (err?.code === "23505") {
      return { success: false, error: "Ya existe una base o fuente con ese nombre." };
    }
    return { success: false, error: err?.message || "Error al crear la fuente." };
  }
}

export async function updateLeadSourceSchedule(
  sourceId: string,
  input: {
    name?: string;
    use_custom_schedule?: boolean;
    active_days?: number[];
    send_window_start?: string;
    send_window_end?: string;
    is_sending_paused?: boolean;
    annual_cost_usd?: number;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    const safeName =
      input.name !== undefined ? input.name.trim() : undefined;
    if (input.name !== undefined && !safeName) {
      return {
        success: false,
        error: "El nombre de la base no puede quedar vacío.",
      };
    }

    const safeDays =
      input.active_days !== undefined
        ? input.active_days.filter((d) => d >= 1 && d <= 7)
        : undefined;

    await query(
      `UPDATE lead_sources
       SET name = COALESCE($1, name),
           use_custom_schedule = COALESCE($2, use_custom_schedule),
           active_days = COALESCE($3::int[], active_days),
           send_window_start = COALESCE($4, send_window_start),
           send_window_end = COALESCE($5, send_window_end),
           is_sending_paused = COALESCE($6, is_sending_paused),
           annual_cost_usd = COALESCE($7, annual_cost_usd),
           updated_at = now()
       WHERE id = $8`,
      [
        safeName ?? null,
        input.use_custom_schedule ?? null,
        safeDays ?? null,
        input.send_window_start ?? null,
        input.send_window_end ?? null,
        input.is_sending_paused ?? null,
        input.annual_cost_usd !== undefined ? Number(input.annual_cost_usd) || 0 : null,
        sourceId,
      ]
    );

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al guardar horario de la base." };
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
