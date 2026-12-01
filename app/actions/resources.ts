"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { type Resource, type CreateResourceInput } from "@/types/database";

export async function getResources(): Promise<Resource[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("resources")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error al obtener recursos:", error);
      return [];
    }

    return (data as Resource[]) || [];
  } catch (err) {
    console.error("Error inesperado en getResources:", err);
    return [];
  }
}

export async function createResource(
  input: CreateResourceInput
): Promise<{ success: boolean; data?: Resource; error?: string }> {
  try {
    if (!input.title || !input.resource_url || !input.category) {
      return { success: false, error: "Título, URL y categoría son campos obligatorios." };
    }

    const { data, error } = await supabaseAdmin
      .from("resources")
      .insert([
        {
          title: input.title.trim(),
          description: input.description?.trim() || null,
          resource_url: input.resource_url.trim(),
          category: input.category.trim(),
        },
      ])
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data as Resource };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear el recurso." };
  }
}

export async function deleteResource(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin.from("resources").delete().eq("id", id);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar recurso." };
  }
}
