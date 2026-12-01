"use server";

import { supabaseAdmin } from "@/lib/supabase";
import {
  type Cadence,
  type CadenceStep,
  type CadenceChannel,
  type CreateCadenceStepInput,
  type CreateCadenceInput,
} from "@/types/database";

export async function getCadences(): Promise<Cadence[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("cadences")
      .select("*, steps:cadence_steps(*, resource:resources(*))")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error al obtener cadencias:", error);
      return [];
    }

    // Ordenar los pasos por step_order
    const formatted = (data as Cadence[]).map((cadence) => ({
      ...cadence,
      steps: cadence.steps
        ? [...cadence.steps].sort((a, b) => a.step_order - b.step_order)
        : [],
    }));

    return formatted;
  } catch (err) {
    console.error("Error inesperado en getCadences:", err);
    return [];
  }
}

export async function createCadenceWithSteps(
  input: CreateCadenceInput
): Promise<{ success: boolean; cadenceId?: string; error?: string }> {
  try {
    if (!input.name || input.name.trim().length === 0) {
      return { success: false, error: "El nombre de la cadencia es obligatorio." };
    }

    if (!input.steps || input.steps.length === 0) {
      return { success: false, error: "La cadencia debe tener al menos un paso." };
    }

    // 1. Crear cabecera de cadencia
    const { data: cadence, error: cadErr } = await supabaseAdmin
      .from("cadences")
      .insert([
        {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          is_active: true,
        },
      ])
      .select("id")
      .single();

    if (cadErr || !cadence) {
      return { success: false, error: cadErr?.message || "Error al crear la cadencia" };
    }

    // 2. Insertar pasos
    const stepsToInsert = input.steps.map((step, index) => ({
      cadence_id: cadence.id,
      step_order: index + 1,
      delay_days: step.delay_days || 0,
      channel: step.channel,
      template_subject: step.template_subject?.trim() || null,
      template_body: step.template_body.trim(),
      resource_id: step.resource_id || null,
    }));

    const { error: stepsErr } = await supabaseAdmin
      .from("cadence_steps")
      .insert(stepsToInsert);

    if (stepsErr) {
      console.error("Error al insertar pasos de cadencia:", stepsErr);
      return { success: false, error: stepsErr.message };
    }

    return { success: true, cadenceId: cadence.id };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear la cadencia." };
  }
}

export async function updateCadenceWithSteps(
  cadenceId: string,
  input: CreateCadenceInput
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!input.name || input.name.trim().length === 0) {
      return { success: false, error: "El nombre de la secuencia es obligatorio." };
    }

    if (!input.steps || input.steps.length === 0) {
      return { success: false, error: "La secuencia debe tener al menos un paso." };
    }

    // 1. Actualizar cabecera
    const { error: cadErr } = await supabaseAdmin
      .from("cadences")
      .update({
        name: input.name.trim(),
        description: input.description?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", cadenceId);

    if (cadErr) {
      return { success: false, error: cadErr.message };
    }

    // 2. Actualizar/insertar pasos sin borrar los existentes (preserva UUIDs y trazabilidad en outreach_logs)
    const stepsToUpsert = input.steps.map((step, index) => ({
      cadence_id: cadenceId,
      step_order: index + 1,
      delay_days: step.delay_days || 0,
      channel: step.channel,
      template_subject: step.template_subject?.trim() || null,
      template_body: step.template_body.trim(),
      resource_id: step.resource_id || null,
      updated_at: new Date().toISOString(),
    }));

    const { error: stepsErr } = await supabaseAdmin
      .from("cadence_steps")
      .upsert(stepsToUpsert, { onConflict: "cadence_id,step_order" });

    if (stepsErr) {
      return { success: false, error: stepsErr.message };
    }

    // Eliminar solo los pasos sobrantes si la secuencia ahora tiene menos pasos
    const { error: cleanupErr } = await supabaseAdmin
      .from("cadence_steps")
      .delete()
      .eq("cadence_id", cadenceId)
      .gt("step_order", input.steps.length);

    if (cleanupErr) {
      return { success: false, error: cleanupErr.message };
    }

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
    const { error } = await supabaseAdmin
      .from("cadences")
      .update({ is_active: isActive })
      .eq("id", id);

    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al alternar estado" };
  }
}

export async function deleteCadence(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin.from("cadences").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar cadencia" };
  }
}
