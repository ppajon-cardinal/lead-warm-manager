"use server";

import { query, withTransaction } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { renderEmailTemplate } from "@/lib/template-engine";
import { type Company, type Lead, type Resource } from "@/types/database";

export interface ManualStepTodayItem {
  enrollment_id: string;
  lead_id: string;
  cadence_id: string;
  cadence_name: string;
  cadence_step_id: string;
  step_order: number;
  total_steps: number;
  first_name: string;
  last_name: string | null;
  email: string;
  linkedin_url: string | null;
  company_name: string | null;
  company_country: string | null;
  action_title: string;
  instructions_preview: string;
  next_run_at: string;
}

export interface TodayManualStepsOverview {
  pendingSteps: ManualStepTodayItem[];
  completedTodayCount: number;
  bounce7d: {
    totalSent: number;
    bounced: number;
    bounceRatePct: number;
  };
}

function buildManualActionTitle(
  rawSubject: string | null,
  contactName: string
): string {
  const subject = (rawSubject || "").trim();
  if (!subject) {
    return `Conectar con ${contactName} en LinkedIn`;
  }

  // Si la plantilla ya incluye el nombre interpolado, respetarlo
  if (subject.toLowerCase().includes(contactName.toLowerCase())) {
    return subject;
  }

  const lower = subject.toLowerCase();
  if (
    (lower.includes("mensaje") || lower.includes("message") || lower.includes("seguimiento")) &&
    !lower.includes("conex") &&
    !lower.includes("conectar") &&
    !lower.includes("connect")
  ) {
    return `Enviar mensaje a ${contactName}`;
  }

  if (
    lower.includes("conex") ||
    lower.includes("conectar") ||
    lower.includes("connect") ||
    lower.includes("invit")
  ) {
    return `Conectar con ${contactName} en LinkedIn`;
  }

  return `${subject} · ${contactName}`;
}

/**
 * Obtiene los pasos manuales (canal linkedin_manual) de inscripciones activas
 * cuyo vencimiento cae hoy o antes en hora Argentina, la cantidad de pasos
 * manuales ya completados hoy y la tasa de rebote real de los últimos 7 días.
 */
export async function getTodayManualSteps(): Promise<TodayManualStepsOverview> {
  try {
    await requireAuth();

    const [pendingRes, completedRes, bounce7dRes] = await Promise.all([
      query<{
        enrollment_id: string;
        lead_id: string;
        cadence_id: string;
        cadence_name: string;
        cadence_step_id: string;
        step_order: number;
        total_steps: number;
        template_subject: string | null;
        template_body: string;
        next_run_at: string;
        lead_json: Lead;
        company_json: Company | null;
        resource_json: Resource | null;
      }>(`
        SELECT
          ce.id AS enrollment_id,
          ce.lead_id,
          ce.cadence_id,
          cad.name AS cadence_name,
          cs.id AS cadence_step_id,
          cs.step_order,
          GREATEST(
            (SELECT COUNT(*)::int FROM cadence_steps cs2 WHERE cs2.cadence_id = ce.cadence_id),
            1
          ) AS total_steps,
          cs.template_subject,
          cs.template_body,
          ce.next_run_at,
          to_jsonb(l.*) AS lead_json,
          CASE WHEN c.id IS NOT NULL THEN to_jsonb(c.*) ELSE NULL END AS company_json,
          CASE WHEN r.id IS NOT NULL THEN to_jsonb(r.*) ELSE NULL END AS resource_json
        FROM cadence_enrollments ce
        JOIN cadences cad ON cad.id = ce.cadence_id
        JOIN cadence_steps cs
          ON cs.cadence_id = ce.cadence_id
         AND cs.step_order = ce.current_step_order
        JOIN leads l ON l.id = ce.lead_id
        LEFT JOIN companies c ON c.id = l.company_id
        LEFT JOIN resources r ON r.id = cs.resource_id
        WHERE ce.status = 'active'
          AND cad.is_active = true
          AND cs.channel = 'linkedin_manual'
          AND l.status NOT IN ('replied', 'bounced', 'unsubscribed')
          AND l.validation_status NOT IN ('invalid_mx', 'role_blocked', 'suppressed')
          AND NOT EXISTS (
            SELECT 1 FROM suppression_list sl
            WHERE sl.email = LOWER(TRIM(l.email))
          )
          AND ce.next_run_at < (
            (date_trunc('day', now() AT TIME ZONE 'America/Argentina/Buenos_Aires') + interval '1 day')
            AT TIME ZONE 'America/Argentina/Buenos_Aires'
          )
        ORDER BY ce.next_run_at ASC, l.created_at ASC
        LIMIT 100
      `),
      query<{ completed_count: number }>(`
        SELECT COUNT(*)::int AS completed_count
        FROM outreach_logs
        WHERE status = 'completed_manual'
          AND sent_at >= (
            date_trunc('day', now() AT TIME ZONE 'America/Argentina/Buenos_Aires')
            AT TIME ZONE 'America/Argentina/Buenos_Aires'
          )
          AND sent_at < (
            (date_trunc('day', now() AT TIME ZONE 'America/Argentina/Buenos_Aires') + interval '1 day')
            AT TIME ZONE 'America/Argentina/Buenos_Aires'
          )
      `),
      query<{ total_sent: number; bounced_count: number }>(`
        SELECT
          COUNT(*) FILTER (WHERE status != 'failed')::int AS total_sent,
          COUNT(*) FILTER (WHERE status = 'bounced' OR bounced_at IS NOT NULL)::int AS bounced_count
        FROM outreach_logs
        WHERE channel = 'email'
          AND sent_at >= now() - interval '7 days'
      `),
    ]);

    const pendingSteps: ManualStepTodayItem[] = pendingRes.rows.map((row) => {
      const leadWithCompany: Lead = {
        ...row.lead_json,
        company: row.company_json ?? undefined,
      };
      const rendered = renderEmailTemplate({
        subject: row.template_subject || "",
        body: row.template_body || "",
        lead: leadWithCompany,
        resource: row.resource_json,
        includeUnsubscribeFooter: false,
      });

      const contactName =
        [row.lead_json.first_name, row.lead_json.last_name]
          .filter(Boolean)
          .join(" ")
          .trim() || row.lead_json.email;

      return {
        enrollment_id: row.enrollment_id,
        lead_id: row.lead_id,
        cadence_id: row.cadence_id,
        cadence_name: row.cadence_name,
        cadence_step_id: row.cadence_step_id,
        step_order: row.step_order,
        total_steps: row.total_steps,
        first_name: row.lead_json.first_name,
        last_name: row.lead_json.last_name,
        email: row.lead_json.email,
        linkedin_url: row.lead_json.linkedin_url,
        company_name: row.company_json?.name ?? null,
        company_country: row.company_json?.country ?? null,
        action_title: buildManualActionTitle(rendered.subject, contactName),
        instructions_preview: rendered.text.trim(),
        next_run_at: row.next_run_at,
      };
    });

    const bRow = bounce7dRes.rows[0];
    const totalSent = bRow?.total_sent ?? 0;
    const bounced = bRow?.bounced_count ?? 0;
    const bounceRatePct =
      totalSent > 0 ? Number(((bounced / totalSent) * 100).toFixed(1)) : 0;

    return {
      pendingSteps,
      completedTodayCount: completedRes.rows[0]?.completed_count ?? 0,
      bounce7d: {
        totalSent,
        bounced,
        bounceRatePct,
      },
    };
  } catch (err) {
    console.error("[ManualSteps] Error en getTodayManualSteps:", err);
    return {
      pendingSteps: [],
      completedTodayCount: 0,
      bounce7d: {
        totalSent: 0,
        bounced: 0,
        bounceRatePct: 0,
      },
    };
  }
}

/**
 * Marca un paso manual como completado:
 * 1. Registra la ejecución en outreach_logs con status = 'completed_manual'.
 * 2. Si existe un próximo paso en la cadencia, avanza current_step_order y calcula next_run_at según delay_days.
 * 3. Si era el último paso, marca la inscripción como 'completed'.
 */
export async function completeManualCadenceStep(
  enrollmentId: string
): Promise<{
  success: boolean;
  error?: string;
  nextStepOrder?: number | null;
  enrollmentCompleted?: boolean;
}> {
  try {
    await requireAuth(["admin", "operator"]);

    if (!enrollmentId || !enrollmentId.trim()) {
      return { success: false, error: "Identificador de inscripción inválido." };
    }

    const result = await withTransaction(async (client) => {
      const { rows: enrRows } = await client.query<{
        id: string;
        lead_id: string;
        cadence_id: string;
        current_step_order: number;
        status: string;
        cadence_name: string;
      }>(
        `SELECT ce.id, ce.lead_id, ce.cadence_id, ce.current_step_order, ce.status,
                cad.name AS cadence_name
         FROM cadence_enrollments ce
         JOIN cadences cad ON cad.id = ce.cadence_id
         WHERE ce.id = $1
         FOR UPDATE OF ce`,
        [enrollmentId]
      );

      const enrollment = enrRows[0];
      if (!enrollment) {
        throw new Error("No se encontró la inscripción en la secuencia.");
      }

      if (enrollment.status !== "active") {
        return {
          nextStepOrder: null,
          enrollmentCompleted: enrollment.status === "completed",
        };
      }

      const [stepRes, leadRes] = await Promise.all([
        client.query<{
          id: string;
          step_order: number;
          channel: string;
          template_subject: string | null;
          template_body: string;
          resource_json: Resource | null;
        }>(
          `SELECT cs.id, cs.step_order, cs.channel, cs.template_subject, cs.template_body,
                  CASE WHEN r.id IS NOT NULL THEN to_jsonb(r.*) ELSE NULL END AS resource_json
           FROM cadence_steps cs
           LEFT JOIN resources r ON r.id = cs.resource_id
           WHERE cs.cadence_id = $1 AND cs.step_order = $2
           LIMIT 1`,
          [enrollment.cadence_id, enrollment.current_step_order]
        ),
        client.query<{
          lead_json: Lead;
          company_json: Company | null;
        }>(
          `SELECT to_jsonb(l.*) AS lead_json,
                  CASE WHEN c.id IS NOT NULL THEN to_jsonb(c.*) ELSE NULL END AS company_json
           FROM leads l
           LEFT JOIN companies c ON c.id = l.company_id
           WHERE l.id = $1
           LIMIT 1`,
          [enrollment.lead_id]
        ),
      ]);

      const currentStep = stepRes.rows[0];
      const leadRow = leadRes.rows[0];
      if (!currentStep || !leadRow) {
        throw new Error("No se encontró el paso actual o el contacto asociado.");
      }

      if (currentStep.channel !== "linkedin_manual") {
        throw new Error(
          "Este paso no es manual; la secuencia ya avanzó a un paso automático."
        );
      }

      const leadWithCompany: Lead = {
        ...leadRow.lead_json,
        company: leadRow.company_json ?? undefined,
      };

      const rendered = renderEmailTemplate({
        subject:
          currentStep.template_subject ||
          `Paso manual LinkedIn — ${enrollment.cadence_name}`,
        body: currentStep.template_body || "",
        lead: leadWithCompany,
        resource: currentStep.resource_json,
        includeUnsubscribeFooter: false,
      });

      await client.query(
        `INSERT INTO outreach_logs
           (lead_id, cadence_step_id, channel, subject, message_body, status, sent_at)
         VALUES ($1, $2, 'linkedin_manual', $3, $4, 'completed_manual', now())`,
        [
          enrollment.lead_id,
          currentStep.id,
          rendered.subject,
          rendered.text,
        ]
      );

      const { rows: nextStepRows } = await client.query<{
        step_order: number;
        delay_days: number;
      }>(
        `SELECT step_order, delay_days
         FROM cadence_steps
         WHERE cadence_id = $1 AND step_order > $2
         ORDER BY step_order ASC
         LIMIT 1`,
        [enrollment.cadence_id, currentStep.step_order]
      );

      const nextStep = nextStepRows[0];
      if (nextStep) {
        const delayDays = Math.max(0, Number(nextStep.delay_days ?? 1));
        const nextRunAt = new Date(
          Date.now() + delayDays * 24 * 60 * 60 * 1000
        ).toISOString();

        await client.query(
          `UPDATE cadence_enrollments
           SET current_step_order = $1,
               last_contacted_at = now(),
               next_run_at = $2,
               updated_at = now()
           WHERE id = $3`,
          [nextStep.step_order, nextRunAt, enrollment.id]
        );

        return {
          nextStepOrder: nextStep.step_order,
          enrollmentCompleted: false,
        };
      }

      await client.query(
        `UPDATE cadence_enrollments
         SET status = 'completed',
             last_contacted_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [enrollment.id]
      );

      return {
        nextStepOrder: null,
        enrollmentCompleted: true,
      };
    });

    return {
      success: true,
      nextStepOrder: result.nextStepOrder,
      enrollmentCompleted: result.enrollmentCompleted,
    };
  } catch (err: any) {
    console.error("[ManualSteps] Error en completeManualCadenceStep:", err);
    return {
      success: false,
      error: err?.message || "No se pudo registrar el paso manual.",
    };
  }
}
