"use server";

import { query } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { type Resource, type CreateResourceInput } from "@/types/database";

export async function getResources(): Promise<Resource[]> {
  try {
    await requireAuth();
    const { rows } = await query<Resource>(
      "SELECT * FROM resources ORDER BY created_at DESC"
    );
    return rows;
  } catch (err) {
    console.error("Error inesperado en getResources:", err);
    return [];
  }
}

export async function createResource(
  input: CreateResourceInput
): Promise<{ success: boolean; data?: Resource; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    if (!input.title || !input.resource_url || !input.category) {
      return { success: false, error: "Título, URL y categoría son campos obligatorios." };
    }

    const { rows } = await query<Resource>(
      `INSERT INTO resources (title, description, resource_url, category)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [
        input.title.trim(),
        input.description?.trim() || null,
        input.resource_url.trim(),
        input.category.trim(),
      ]
    );

    return { success: true, data: rows[0] };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear el recurso." };
  }
}

export async function deleteResource(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAuth(["admin", "operator"]);
    await query("DELETE FROM resources WHERE id = $1", [id]);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar recurso." };
  }
}
