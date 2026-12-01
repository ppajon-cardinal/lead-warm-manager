import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { sendEmailSafe, DEFAULT_FROM_EMAIL, DEFAULT_REPLY_TO_EMAIL } from "@/lib/resend";
import { checkDailyEmailQuota, getRandomEmailDelayMs } from "@/lib/email-limits";
import { renderEmailTemplate } from "@/lib/template-engine";

export const dynamic = "force-dynamic";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // En desarrollo local sin CRON_SECRET configurado
  const authHeader = req.headers.get("authorization");
  const tokenQuery = req.nextUrl.searchParams.get("secret");
  return authHeader === `Bearer ${secret}` || tokenQuery === secret;
}

/**
 * Motor de ejecución de cadencias (diseñado para Coolify Scheduled Tasks).
 * Ejemplo de llamada cada 30-60 min en horario laboral:
 *   curl -H "Authorization: Bearer $CRON_SECRET" "https://warm.tu-dominio.com/api/cron/process-cadences?batchSize=5"
 */
export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const batchSize = Math.min(
    15,
    Math.max(1, parseInt(req.nextUrl.searchParams.get("batchSize") || "5", 10))
  );
  const dryRun = req.nextUrl.searchParams.get("dryRun") === "true";
  const skipDelay = req.nextUrl.searchParams.get("skipDelay") === "true" || dryRun;

  try {
    // 1. Leer configuración de calentamiento si existe en BD
    const { data: warmupRow } = await supabaseAdmin
      .from("domain_warmup_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (warmupRow?.is_paused) {
      return NextResponse.json({
        ok: true,
        paused: true,
        message: "Envíos pausados manualmente en domain_warmup_settings.",
        processed: 0,
      });
    }

    const dailyLimit = Math.min(
      30,
      warmupRow?.current_daily_limit ?? parseInt(process.env.MAX_DAILY_EMAILS || "30", 10)
    );
    const minDelay = warmupRow?.min_delay_seconds ?? 45;
    const maxDelay = warmupRow?.max_delay_seconds ?? 120;
    const maxBouncePct = Number(warmupRow?.max_bounce_rate_pct ?? 3.0);

    // 2. Circuit Breaker de Rebotes (últimos 7 días)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: recentLogs } = await supabaseAdmin
      .from("outreach_logs")
      .select("status")
      .eq("channel", "email")
      .gte("sent_at", sevenDaysAgo);

    if (recentLogs && recentLogs.length >= 10) {
      const bouncedCount = recentLogs.filter((l) => l.status === "bounced").length;
      const bounceRatePct = (bouncedCount / recentLogs.length) * 100;
      if (bounceRatePct > maxBouncePct) {
        if (warmupRow?.id && !dryRun) {
          await supabaseAdmin
            .from("domain_warmup_settings")
            .update({ is_paused: true, updated_at: new Date().toISOString() })
            .eq("id", warmupRow.id);
        }
        return NextResponse.json({
          ok: false,
          circuitBreakerTripped: true,
          bounceRatePct: Number(bounceRatePct.toFixed(2)),
          maxBouncePct,
          message: `Circuit breaker activado: tasa de rebote ${bounceRatePct.toFixed(1)}% supera el máximo de ${maxBouncePct}%. Envíos pausados automáticamente para proteger Resend y tu dominio.`,
        });
      }
    }

    // 3. Verificar cuota diaria (últimas 24h)
    const quota = await checkDailyEmailQuota(dailyLimit);
    if (!quota.canSend) {
      return NextResponse.json({
        ok: true,
        quotaReached: true,
        quota,
        processed: 0,
        message: quota.reason,
      });
    }

    const maxToProcess = Math.min(batchSize, quota.remainingToday);
    const nowIso = new Date().toISOString();

    // 4. Buscar inscripciones activas vencidas
    const { data: dueEnrollments, error: enrollErr } = await supabaseAdmin
      .from("cadence_enrollments")
      .select(`
        *,
        lead:leads(*, company:companies(*)),
        cadence:cadences(
          id,
          name,
          is_active,
          steps:cadence_steps(*, resource:resources(*))
        )
      `)
      .eq("status", "active")
      .lte("next_run_at", nowIso)
      .order("next_run_at", { ascending: true })
      .limit(maxToProcess);

    if (enrollErr) {
      return NextResponse.json({ ok: false, error: enrollErr.message }, { status: 500 });
    }

    if (!dueEnrollments || dueEnrollments.length === 0) {
      return NextResponse.json({
        ok: true,
        processed: 0,
        quota,
        message: "No hay pasos pendientes de envío en este momento.",
      });
    }

    const results: {
      leadEmail: string;
      status: string;
      stepOrder: number;
      resendId?: string;
      note?: string;
    }[] = [];

    for (let i = 0; i < dueEnrollments.length; i++) {
      const enrollment: any = dueEnrollments[i];
      const lead = enrollment.lead;
      const cadence = enrollment.cadence;

      if (!lead || !cadence || !cadence.is_active) {
        continue;
      }

      // Verificar si el lead fue suprimido, rebotado o ya respondió
      const { data: suppressed } = await supabaseAdmin
        .from("suppression_list")
        .select("reason")
        .eq("email", lead.email.toLowerCase().trim())
        .maybeSingle();

      if (
        suppressed ||
        ["replied", "bounced", "unsubscribed"].includes(lead.status) ||
        ["invalid_mx", "role_blocked", "suppressed"].includes(lead.validation_status)
      ) {
        if (!dryRun) {
          await supabaseAdmin
            .from("cadence_enrollments")
            .update({ status: "paused", updated_at: new Date().toISOString() })
            .eq("id", enrollment.id);
        }
        results.push({
          leadEmail: lead.email,
          status: "skipped_protected",
          stepOrder: enrollment.current_step_order,
          note: suppressed ? `En blacklist (${suppressed.reason})` : `Estado protegido (${lead.status})`,
        });
        continue;
      }

      const steps = [...(cadence.steps || [])].sort(
        (a: any, b: any) => a.step_order - b.step_order
      );
      const currentStep = steps.find(
        (s: any) => s.step_order === enrollment.current_step_order
      );

      if (!currentStep) {
        if (!dryRun) {
          await supabaseAdmin
            .from("cadence_enrollments")
            .update({ status: "completed", updated_at: new Date().toISOString() })
            .eq("id", enrollment.id);
          if (lead.status === "in_sequence") {
            await supabaseAdmin
              .from("leads")
              .update({ status: "unresponsive", updated_at: new Date().toISOString() })
              .eq("id", lead.id);
          }
        }
        continue;
      }

      // Si el paso es manual (ej. LinkedIn), no se envía email automático
      if (currentStep.channel !== "email") {
        results.push({
          leadEmail: lead.email,
          status: "awaiting_manual_step",
          stepOrder: currentStep.step_order,
          note: `Paso manual (${currentStep.channel})`,
        });
        continue;
      }

      const rendered = renderEmailTemplate({
        subject: currentStep.template_subject || `Colaboración B2B — ${cadence.name}`,
        body: currentStep.template_body,
        lead,
        resource: currentStep.resource,
      });

      if (dryRun) {
        results.push({
          leadEmail: lead.email,
          status: "dry_run_ready",
          stepOrder: currentStep.step_order,
          note: `Asunto: ${rendered.subject}`,
        });
        continue;
      }

      try {
        const sent = await sendEmailSafe({
          to: lead.email,
          subject: rendered.subject,
          html: rendered.html,
          from: warmupRow?.sender_email || DEFAULT_FROM_EMAIL,
          replyTo: warmupRow?.reply_to_email || DEFAULT_REPLY_TO_EMAIL,
          headers: {
            "List-Unsubscribe": `<${rendered.unsubscribeUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
          tags: [
            { name: "lead_id", value: lead.id },
            { name: "cadence_id", value: cadence.id },
            { name: "step_order", value: String(currentStep.step_order) },
          ],
        });

        // Registrar en outreach_logs
        await supabaseAdmin.from("outreach_logs").insert([
          {
            lead_id: lead.id,
            cadence_step_id: currentStep.id,
            channel: "email",
            subject: rendered.subject,
            message_body: rendered.html,
            resend_email_id: sent?.id || null,
            status: "sent",
            sent_at: new Date().toISOString(),
          },
        ]);

        // Programar siguiente paso o completar secuencia
        const nextStep = steps.find(
          (s: any) => s.step_order === currentStep.step_order + 1
        );

        if (nextStep) {
          const nextRunAt = new Date(
            Date.now() + (nextStep.delay_days || 1) * 24 * 60 * 60 * 1000
          ).toISOString();

          await supabaseAdmin
            .from("cadence_enrollments")
            .update({
              current_step_order: nextStep.step_order,
              last_contacted_at: new Date().toISOString(),
              next_run_at: nextRunAt,
              updated_at: new Date().toISOString(),
            })
            .eq("id", enrollment.id);
        } else {
          await supabaseAdmin
            .from("cadence_enrollments")
            .update({
              status: "completed",
              last_contacted_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", enrollment.id);
        }

        results.push({
          leadEmail: lead.email,
          status: "sent",
          stepOrder: currentStep.step_order,
          resendId: sent?.id,
        });

        // Delay humano aleatorio entre correos de la misma tanda
        if (!skipDelay && i < dueEnrollments.length - 1) {
          const delayMs = getRandomEmailDelayMs(minDelay, maxDelay);
          await sleep(delayMs);
        }
      } catch (sendErr: any) {
        await supabaseAdmin.from("outreach_logs").insert([
          {
            lead_id: lead.id,
            cadence_step_id: currentStep.id,
            channel: "email",
            subject: rendered.subject,
            message_body: rendered.html,
            status: "failed",
            error_message: sendErr?.message || "Error de envío",
            sent_at: new Date().toISOString(),
          },
        ]);

        results.push({
          leadEmail: lead.email,
          status: "failed",
          stepOrder: currentStep.step_order,
          note: sendErr?.message,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      dryRun,
      processed: results.length,
      quotaBeforeRun: quota,
      results,
    });
  } catch (err: any) {
    console.error("[Cron process-cadences] Error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error interno en cron." },
      { status: 500 }
    );
  }
}
