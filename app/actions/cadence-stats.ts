"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export interface CadenceEnrollmentStats {
  enrolled: number;
  inProgress: number;
  replied: number;
}

/**
 * Consulta de solo lectura sobre cadence_enrollments para mostrar
 * Inscriptos, En curso y Respondieron por secuencia en CadencesView.
 */
export async function getCadenceEnrollmentStats(): Promise<
  Record<string, CadenceEnrollmentStats>
> {
  try {
    await requireAuth();
    const { rows } = await query<{
      cadence_id: string;
      enrolled: number;
      in_progress: number;
      replied: number;
    }>(`
      SELECT
        ce.cadence_id,
        COUNT(*)::int AS enrolled,
        COUNT(*) FILTER (WHERE ce.status = 'active' AND c.is_active = true)::int AS in_progress,
        COUNT(*) FILTER (
          WHERE ce.status = 'replied'
             OR l.status IN ('replied', 'assigned_to_sales', 'added_to_master')
        )::int AS replied
      FROM cadence_enrollments ce
      JOIN cadences c ON c.id = ce.cadence_id
      LEFT JOIN leads l ON l.id = ce.lead_id
      GROUP BY ce.cadence_id
    `);

    const statsByCadence: Record<string, CadenceEnrollmentStats> = {};
    for (const row of rows) {
      statsByCadence[row.cadence_id] = {
        enrolled: row.enrolled || 0,
        inProgress: row.in_progress || 0,
        replied: row.replied || 0,
      };
    }

    return statsByCadence;
  } catch (err) {
    console.error("Error al consultar métricas de inscripciones por secuencia:", err);
    return {};
  }
}
