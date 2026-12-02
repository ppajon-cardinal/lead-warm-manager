"use server";

import { query, withTransaction } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  type Cadence,
  type CadenceStep,
  type CreateCadenceInput,
} from "@/types/database";

export async function getCadences(): Promise<Cadence[]> {
  try {
    await requireAuth();
    const [cadencesRes, stepsRes] = await Promise.all([
      query<Cadence>("SELECT * FROM cadences ORDER BY created_at DESC"),
      query<CadenceStep>(
        `SELECT cs.*,
                CASE WHEN r.id IS NOT NULL THEN to_jsonb(r.*) ELSE NULL END AS resource
         FROM cadence_steps cs
         LEFT JOIN resources r ON r.id = cs.resource_id
         ORDER BY cs.step_order ASC`
      ),
    ]);

    const stepsByCadence = new Map<string, CadenceStep[]>();
    for (const step of stepsRes.rows) {
      const list = stepsByCadence.get(step.cadence_id) || [];
      list.push(step);
      stepsByCadence.set(step.cadence_id, list);
    }

    return cadencesRes.rows.map((cadence) => ({
      ...cadence,
      steps: stepsByCadence.get(cadence.id) || [],
    }));
  } catch (err) {
    console.error("Error inesperado en getCadences:", err);
    return [];
  }
}

export async function createCadenceWithSteps(
  input: CreateCadenceInput
): Promise<{ success: boolean; cadenceId?: string; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    if (!input.name || input.name.trim().length === 0) {
      return { success: false, error: "El nombre de la cadencia es obligatorio." };
    }

    if (!input.steps || input.steps.length === 0) {
      return { success: false, error: "La cadencia debe tener al menos un paso." };
    }

    const cadenceId = await withTransaction(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO cadences (name, description, is_active)
         VALUES ($1, $2, true)
         RETURNING id`,
        [input.name.trim(), input.description?.trim() || null]
      );
      const newCadenceId = rows[0].id;

      for (let index = 0; index < input.steps.length; index++) {
        const step = input.steps[index];
        await client.query(
          `INSERT INTO cadence_steps
             (cadence_id, step_order, delay_days, channel, template_subject, template_body, resource_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            newCadenceId,
            index + 1,
            step.delay_days || 0,
            step.channel,
            step.template_subject?.trim() || null,
            step.template_body.trim(),
            step.resource_id || null,
          ]
        );
      }

      return newCadenceId;
    });

    return { success: true, cadenceId };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear la cadencia." };
  }
}

export async function updateCadenceWithSteps(
  cadenceId: string,
  input: CreateCadenceInput
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    if (!input.name || input.name.trim().length === 0) {
      return { success: false, error: "El nombre de la secuencia es obligatorio." };
    }

    if (!input.steps || input.steps.length === 0) {
      return { success: false, error: "La secuencia debe tener al menos un paso." };
    }

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE cadences
         SET name = $1, description = $2, updated_at = now()
         WHERE id = $3`,
        [input.name.trim(), input.description?.trim() || null, cadenceId]
      );

      // Actualizar/insertar pasos sin borrar los existentes (preserva UUIDs y trazabilidad en outreach_logs)
      for (let index = 0; index < input.steps.length; index++) {
        const step = input.steps[index];
        await client.query(
          `INSERT INTO cadence_steps
             (cadence_id, step_order, delay_days, channel, template_subject, template_body, resource_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (cadence_id, step_order) DO UPDATE SET
             delay_days = EXCLUDED.delay_days,
             channel = EXCLUDED.channel,
             template_subject = EXCLUDED.template_subject,
             template_body = EXCLUDED.template_body,
             resource_id = EXCLUDED.resource_id,
             updated_at = now()`,
          [
            cadenceId,
            index + 1,
            step.delay_days || 0,
            step.channel,
            step.template_subject?.trim() || null,
            step.template_body.trim(),
            step.resource_id || null,
          ]
        );
      }

      await client.query(
        "DELETE FROM cadence_steps WHERE cadence_id = $1 AND step_order > $2",
        [cadenceId, input.steps.length]
      );
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar la secuencia." };
  }
}

export async function toggleCadenceStatus(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query(
      "UPDATE cadences SET is_active = $1, updated_at = now() WHERE id = $2",
      [isActive, id]
    );
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al alternar estado" };
  }
}

export async function deleteCadence(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query("DELETE FROM cadences WHERE id = $1", [id]);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar cadencia" };
  }
}
