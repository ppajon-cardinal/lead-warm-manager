"use server";

import { supabaseAdmin } from "@/lib/supabase";
import { type ValidatedLead } from "@/lib/csv-importer";
import {
  type Lead,
  type LeadStatus,
  type ImportBatchResult,
  type LeadFormData,
} from "@/types/database";

/**
 * Inserta un lote de leads validados en Supabase, creando o vinculando sus empresas automáticamente.
 */
export async function importLeadsBatch(leads: ValidatedLead[]): Promise<ImportBatchResult> {
  try {
    if (!leads || leads.length === 0) {
      return {
        success: true,
        insertedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        createdCompaniesCount: 0,
      };
    }

    // 1. Identificar empresas únicas en el lote
    const companyMap = new Map<string, { website?: string; country?: string }>();
    leads.forEach((l) => {
      const name = (l.company_name || "").trim();
      if (name && !companyMap.has(name.toLowerCase())) {
        companyMap.set(name.toLowerCase(), {
          website: l.company_website?.trim() || undefined,
          country: l.company_country?.trim() || undefined,
        });
      }
    });

    // 2. Buscar empresas existentes en Supabase
    const companyNames = Array.from(companyMap.keys());
    const companyNameToId = new Map<string, string>();

    if (companyNames.length > 0) {
      const { data: existingCompanies, error: compFetchErr } = await supabaseAdmin
        .from("companies")
        .select("id, name");

      if (compFetchErr) {
        console.error("Error al buscar empresas:", compFetchErr);
      } else if (existingCompanies) {
        existingCompanies.forEach((c) => {
          companyNameToId.set(c.name.toLowerCase().trim(), c.id);
        });
      }

      // 3. Crear empresas que aún no existan
      const companiesToInsert: { name: string; website?: string; country?: string }[] = [];
      for (const [lowerName, info] of companyMap.entries()) {
        if (!companyNameToId.has(lowerName)) {
          // Obtener el nombre original capitalizado del primer lead que la mencionó
          const originalName =
            leads.find((l) => (l.company_name || "").toLowerCase().trim() === lowerName)?.company_name?.trim() ||
            lowerName;

          companiesToInsert.push({
            name: originalName,
            website: info.website,
            country: info.country,
          });
        }
      }

      if (companiesToInsert.length > 0) {
        const { data: insertedCompanies, error: compInsertErr } = await supabaseAdmin
          .from("companies")
          .insert(companiesToInsert)
          .select("id, name");

        if (compInsertErr) {
          console.error("Error al insertar nuevas empresas:", compInsertErr);
        } else if (insertedCompanies) {
          insertedCompanies.forEach((c) => {
            companyNameToId.set(c.name.toLowerCase().trim(), c.id);
          });
        }
      }
    }

    // 4. Preparar leads para inserción con company_id vinculado
    const leadsToUpsert = leads.map((l) => {
      const compName = (l.company_name || "").toLowerCase().trim();
      const companyId = compName ? companyNameToId.get(compName) || null : null;

      return {
        first_name: l.first_name,
        last_name: l.last_name || null,
        email: l.email.toLowerCase().trim(),
        linkedin_url: l.linkedin_url || null,
        preferred_language: l.preferred_language,
        interests: l.interests || [],
        status: (l.status || "new") as LeadStatus,
        notes: l.notes || null,
        company_id: companyId,
      };
    });

    // 5. Upsert en la tabla leads usando el email como clave única
    const { data: upsertedData, error: leadsErr } = await supabaseAdmin
      .from("leads")
      .upsert(leadsToUpsert, {
        onConflict: "email",
        ignoreDuplicates: false, // actualiza si ya existe
      })
      .select("id");

    if (leadsErr) {
      console.error("Error al insertar leads:", leadsErr);
      return {
        success: false,
        insertedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        createdCompaniesCount: 0,
        error: leadsErr.message,
      };
    }

    return {
      success: true,
      insertedCount: upsertedData?.length || 0,
      updatedCount: 0,
      skippedCount: 0,
      createdCompaniesCount: companyNameToId.size,
    };
  } catch (err: any) {
    console.error("Error inesperado en importLeadsBatch:", err);
    return {
      success: false,
      insertedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      createdCompaniesCount: 0,
      error: err?.message || "Error al procesar el lote de leads.",
    };
  }
}

/**
 * Obtiene todos los leads con sus empresas asociadas y estado de secuencia/paso actual.
 */
export async function getLeads(filters?: {
  status?: string;
  language?: string;
  search?: string;
}): Promise<Lead[]> {
  try {
    let query = supabaseAdmin
      .from("leads")
      .select(`
        *,
        company:companies(*),
        enrollments:cadence_enrollments(
          id,
          cadence_id,
          current_step_order,
          status,
          next_run_at,
          last_contacted_at,
          cadence:cadences(
            name,
            steps:cadence_steps(id, step_order, channel)
          )
        )
      `)
      .order("created_at", { ascending: false });

    if (filters?.status && filters.status !== "all") {
      query = query.eq("status", filters.status);
    }

    if (filters?.language && filters.language !== "all") {
      query = query.eq("preferred_language", filters.language);
    }

    if (filters?.search && filters.search.trim()) {
      const term = `%${filters.search.trim()}%`;
      query = query.or(`first_name.ilike.${term},last_name.ilike.${term},email.ilike.${term}`);
    }

    const { data, error } = await query;

    if (error) {
      console.error("Error en getLeads:", error);
      return [];
    }

    // Normalizar datos para adjuntar la secuencia y paso actual
    const formatted: Lead[] = ((data as any[]) || []).map((item) => {
      const activeEnrollment = item.enrollments?.[0];
      let enrollmentInfo = undefined;

      if (activeEnrollment && activeEnrollment.cadence) {
        const steps = activeEnrollment.cadence.steps || [];
        const currentStep = steps.find(
          (s: any) => s.step_order === activeEnrollment.current_step_order
        );

        enrollmentInfo = {
          cadence_id: activeEnrollment.cadence_id,
          cadence_name: activeEnrollment.cadence.name,
          current_step_order: activeEnrollment.current_step_order,
          total_steps: steps.length || 1,
          step_channel: currentStep?.channel || "email",
          next_run_at: activeEnrollment.next_run_at,
          last_contacted_at: activeEnrollment.last_contacted_at,
        };
      }

      return {
        id: item.id,
        company_id: item.company_id,
        first_name: item.first_name,
        last_name: item.last_name,
        email: item.email,
        linkedin_url: item.linkedin_url,
        preferred_language: item.preferred_language,
        interests: item.interests || [],
        status: item.status as LeadStatus,
        notes: item.notes,
        created_at: item.created_at,
        updated_at: item.updated_at,
        company: item.company,
        enrollment: enrollmentInfo,
      };
    });

    return formatted;
  } catch (err) {
    console.error("Error inesperado en getLeads:", err);
    return [];
  }
}

/**
 * Actualiza el estado de un lead (usado en el Kanban para mover entre columnas)
 */
export async function updateLeadStatus(
  leadId: string,
  newStatus: LeadStatus
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin
      .from("leads")
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq("id", leadId);

    if (error) {
      return { success: false, error: error.message };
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
    // 1. Crear o actualizar inscripción en cadence_enrollments
    const { error: enrollErr } = await supabaseAdmin
      .from("cadence_enrollments")
      .upsert(
        {
          lead_id: leadId,
          cadence_id: cadenceId,
          current_step_order: 1,
          status: "active",
          next_run_at: new Date().toISOString(),
        },
        { onConflict: "lead_id,cadence_id" }
      );

    if (enrollErr) {
      return { success: false, error: enrollErr.message };
    }

    // 2. Cambiar estado del lead a 'in_sequence'
    await supabaseAdmin
      .from("leads")
      .update({ status: "in_sequence", updated_at: new Date().toISOString() })
      .eq("id", leadId);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al inscribir en secuencia" };
  }
}

/**
 * Avanza manualmente el paso de un lead dentro de su secuencia
 */
export async function advanceLeadStep(
  leadId: string,
  newStepOrder: number
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin
      .from("cadence_enrollments")
      .update({
        current_step_order: newStepOrder,
        last_contacted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("lead_id", leadId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al avanzar paso" };
  }
}

/**
 * Elimina un lead de la base de datos
 */
export async function deleteLead(leadId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabaseAdmin.from("leads").delete().eq("id", leadId);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar lead" };
  }
}

/**
 * Crea un nuevo lead manualmente en Supabase con su empresa asociada
 */
export async function createLead(
  formData: LeadFormData
): Promise<{ success: boolean; data?: Lead; error?: string }> {
  try {
    const email = formData.email?.trim().toLowerCase();
    if (!email) {
      return { success: false, error: "El correo electrónico es obligatorio." };
    }

    // 1. Manejar empresa si fue provista
    let companyId: string | null = null;
    const companyName = formData.company_name?.trim();
    if (companyName) {
      const { data: existingComp } = await supabaseAdmin
        .from("companies")
        .select("id")
        .ilike("name", companyName)
        .limit(1)
        .maybeSingle();

      if (existingComp) {
        companyId = existingComp.id;
      } else {
        const { data: newComp, error: newCompErr } = await supabaseAdmin
          .from("companies")
          .insert([
            {
              name: companyName,
              website: formData.company_website?.trim() || null,
              country: formData.company_country?.trim() || null,
            },
          ])
          .select("id")
          .single();

        if (!newCompErr && newComp) {
          companyId = newComp.id;
        }
      }
    }

    // 2. Insertar el lead
    const initialStatus = formData.cadence_id
      ? "in_sequence"
      : (formData.status || "new");

    const { data: newLead, error: leadErr } = await supabaseAdmin
      .from("leads")
      .insert([
        {
          email,
          first_name: formData.first_name?.trim() || email.split("@")[0],
          last_name: formData.last_name?.trim() || null,
          company_id: companyId,
          linkedin_url: formData.linkedin_url?.trim() || null,
          preferred_language: formData.preferred_language || "en",
          interests: formData.interests || [],
          status: initialStatus,
          notes: formData.notes?.trim() || null,
        },
      ])
      .select("*, company:companies(*)")
      .single();

    if (leadErr) {
      if (leadErr.code === "23505") {
        return { success: false, error: "Ya existe un contacto registrado con este correo." };
      }
      return { success: false, error: leadErr.message };
    }

    // 3. Inscribir en secuencia si se seleccionó una
    if (formData.cadence_id && newLead) {
      await supabaseAdmin.from("cadence_enrollments").insert([
        {
          lead_id: newLead.id,
          cadence_id: formData.cadence_id,
          current_step_order: 1,
          status: "active",
          next_run_at: new Date().toISOString(),
        },
      ]);
    }

    return { success: true, data: newLead as unknown as Lead };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al crear contacto." };
  }
}

/**
 * Modifica los datos de un lead existente
 */
export async function updateLead(
  leadId: string,
  formData: LeadFormData
): Promise<{ success: boolean; data?: Lead; error?: string }> {
  try {
    const email = formData.email?.trim().toLowerCase();
    if (!email) {
      return { success: false, error: "El correo electrónico es obligatorio." };
    }

    // 1. Manejar empresa
    let companyId: string | null = null;
    const companyName = formData.company_name?.trim();
    if (companyName) {
      const { data: existingComp } = await supabaseAdmin
        .from("companies")
        .select("id")
        .ilike("name", companyName)
        .limit(1)
        .maybeSingle();

      if (existingComp) {
        companyId = existingComp.id;
        // Actualizar país / website si cambiaron
        await supabaseAdmin
          .from("companies")
          .update({
            country: formData.company_country?.trim() || undefined,
            website: formData.company_website?.trim() || undefined,
          })
          .eq("id", companyId);
      } else {
        const { data: newComp } = await supabaseAdmin
          .from("companies")
          .insert([
            {
              name: companyName,
              website: formData.company_website?.trim() || null,
              country: formData.company_country?.trim() || null,
            },
          ])
          .select("id")
          .single();

        if (newComp) companyId = newComp.id;
      }
    }

    // 2. Actualizar lead
    const updatePayload: any = {
      email,
      first_name: formData.first_name?.trim() || email.split("@")[0],
      last_name: formData.last_name?.trim() || null,
      linkedin_url: formData.linkedin_url?.trim() || null,
      preferred_language: formData.preferred_language || "en",
      interests: formData.interests || [],
      notes: formData.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    if (companyId !== null) {
      updatePayload.company_id = companyId;
    }

    if (formData.status) {
      updatePayload.status = formData.status;
    }

    const { data: updatedLead, error: updateErr } = await supabaseAdmin
      .from("leads")
      .update(updatePayload)
      .eq("id", leadId)
      .select("*, company:companies(*)")
      .single();

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    // 3. Manejar inscripción en secuencia si se modificó
    if (formData.cadence_id) {
      await supabaseAdmin.from("cadence_enrollments").upsert(
        {
          lead_id: leadId,
          cadence_id: formData.cadence_id,
          current_step_order: 1,
          status: "active",
          next_run_at: new Date().toISOString(),
        },
        { onConflict: "lead_id,cadence_id" }
      );
      await supabaseAdmin
        .from("leads")
        .update({ status: "in_sequence" })
        .eq("id", leadId);
    }

    return { success: true, data: updatedLead as unknown as Lead };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar contacto." };
  }
}
