"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

/**
 * Consulta de solo lectura sobre cadence_steps para saber en cuántas
 * secuencias distintas se usa cada recurso.
 */
export async function getResourceSequenceCounts(): Promise<
  Record<string, number>
> {
  try {
    await requireAuth();
    const { rows } = await query<{
      resource_id: string;
      sequence_count: number;
    }>(`
      SELECT
        resource_id,
        COUNT(DISTINCT cadence_id)::int AS sequence_count
      FROM cadence_steps
      WHERE resource_id IS NOT NULL
      GROUP BY resource_id
    `);

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.resource_id] = row.sequence_count || 0;
    }
    return counts;
  } catch (err) {
    console.error("Error al consultar uso de recursos en secuencias:", err);
    return {};
  }
}
