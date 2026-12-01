"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { type LeadSource, type ImportBatch } from "@/types/database";

export async function getLeadSources(): Promise<LeadSource[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("lead_sources")
      .select("*")
      .order("name", { ascending: true });

    if (error) {
      // Si la migración 002 aún no se ejecutó, devolver array vacío sin romper la app
      console.warn("[Sources] getLeadSources:", error.message);
      return [];
    }

    return (data as LeadSource[]) || [];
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

    const { data, error } = await supabaseAdmin
      .from("lead_sources")
      .insert([
        {
          slug,
          name,
          description: input.description?.trim() || null,
          annual_cost_usd: Number(input.annual_cost_usd) || 0,
        },
      ])
      .select("*")
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data as LeadSource };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear la fuente." };
  }
}

export async function getImportBatches(): Promise<ImportBatch[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("import_batches")
      .select("*, source:lead_sources(*)")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      console.warn("[Sources] getImportBatches:", error.message);
      return [];
    }

    return (data as ImportBatch[]) || [];
  } catch (err) {
    console.error("Error inesperado en getImportBatches:", err);
    return [];
  }
}
