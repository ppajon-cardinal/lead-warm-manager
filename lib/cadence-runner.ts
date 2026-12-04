import { query } from "@/lib/db";
import { sendEmailSafe, DEFAULT_FROM_EMAIL, DEFAULT_REPLY_TO_EMAIL } from "@/lib/resend";
import { checkDailyEmailQuota, getRandomEmailDelayMs } from "@/lib/email-limits";
import { renderEmailTemplate } from "@/lib/template-engine";
import {
  getArgentinaNowParts,
  isWithinArgentinaSchedule,
  type ScheduleWindowConfig,
} from "@/lib/schedule";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RunOutreachBatchOptions {
  batchSize?: number;
  dryRun?: boolean;
  skipDelay?: boolean;
  force?: boolean;
}

export interface BatchResultItem {
  leadEmail: string;
  leadName?: string;
  companyLine?: string;
  cadenceName?: string;
  subject?: string;
  baseName: string;
  status: string;
  stepOrder: number;
  resendId?: string;
  note?: string;
}

export async function runOutreachBatch(options: RunOutreachBatchOptions = {}) {
  const dryRun = Boolean(options.dryRun);
  const skipDelay = Boolean(options.skipDelay) || dryRun;
  const force = Boolean(options.force);

  // 1. Leer configuración de calentamiento y agenda global
  const { rows: warmupRows } = await query("SELECT * FROM domain_warmup_settings LIMIT 1");
  const warmupRow = warmupRows[0];

  if (warmupRow?.is_paused) {
    return {
      ok: true,
      paused: true,
      message: "Envíos pausados manualmente en configuración de warmup.",
      processed: 0,
      results: [] as BatchResultItem[],
    };
  }

  const dailyLimit = Math.min(
    30,
    warmupRow?.current_daily_limit ?? parseInt(process.env.MAX_DAILY_EMAILS || "30", 10)
  );
  const batchSize = Math.min(
    15,
    Math.max(1, options.batchSize ?? warmupRow?.batch_size ?? 5)
  );
  const minIntervalMinutes = Number(warmupRow?.min_interval_minutes ?? 55);
  const minDelay = Number(warmupRow?.min_delay_seconds ?? 45);
  const maxDelay = Number(warmupRow?.max_delay_seconds ?? 120);
  const maxBouncePct = Number(warmupRow?.max_bounce_rate_pct ?? 3.0);

  const globalSchedule: ScheduleWindowConfig = {
    active_days: warmupRow?.active_days ?? [1, 2, 3, 4, 5],
    send_window_start: warmupRow?.send_window_start ?? "09:00",
    send_window_end: warmupRow?.send_window_end ?? "18:00",
  };

  // 2. Verificar intervalo mínimo entre tandas (si el cron de Coolify corre cada 15/30 min)
  if (!dryRun && !force && warmupRow?.last_batch_run_at) {
    const elapsedMs = Date.now() - new Date(warmupRow.last_batch_run_at).getTime();
    const requiredMs = Math.max(1, minIntervalMinutes) * 60 * 1000;
    if (elapsedMs < requiredMs) {
      const waitMins = Math.ceil((requiredMs - elapsedMs) / 60000);
      return {
        ok: true,
        skippedInterval: true,
        processed: 0,
        argTime: getArgentinaNowParts().dateTimeStr,
        message: `Esperando intervalo mínimo entre tandas (${minIntervalMinutes} min). Próxima tanda habilitada en ~${waitMins} min.`,
        results: [] as BatchResultItem[],
      };
    }
  }

  // 3. Circuit Breaker de Rebotes (últimos 7 días)
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { rows: recentLogs } = await query<{ status: string }>(
    "SELECT status FROM outreach_logs WHERE channel = 'email' AND sent_at >= $1",
    [sevenDaysAgo]
  );

  if (recentLogs.length >= 10) {
    const bouncedCount = recentLogs.filter((l) => l.status === "bounced").length;
    const bounceRatePct = (bouncedCount / recentLogs.length) * 100;
    if (bounceRatePct > maxBouncePct) {
      if (warmupRow?.id && !dryRun) {
        await query(
          "UPDATE domain_warmup_settings SET is_paused = true, updated_at = now() WHERE id = $1",
          [warmupRow.id]
        );
      }
      return {
        ok: false,
        circuitBreakerTripped: true,
        bounceRatePct: Number(bounceRatePct.toFixed(2)),
        maxBouncePct,
        processed: 0,
        message: `Circuit breaker activado: tasa de rebote ${bounceRatePct.toFixed(1)}% supera el máximo de ${maxBouncePct}%. Envíos pausados automáticamente para proteger Resend y tu dominio.`,
        results: [] as BatchResultItem[],
      };
    }
  }

  // 4. Verificar cuota diaria (últimas 24h)
  const quota = await checkDailyEmailQuota(dailyLimit);
  if (!quota.canSend) {
    return {
      ok: true,
      quotaReached: true,
      quota,
      processed: 0,
      message: quota.reason,
      results: [] as BatchResultItem[],
    };
  }

  const maxToProcess = Math.min(batchSize, quota.remainingToday);
  const now = new Date();
  const nowIso = now.toISOString();

  // 5. Buscar hasta 100 inscripciones vencidas (para poder filtrar por horario de cada base sin bloquear otras)
  const { rows: candidateEnrollments } = await query<any>(
    `SELECT
       ce.*,
       CASE WHEN l.id IS NOT NULL THEN (
         to_jsonb(l.*) || jsonb_build_object(
           'company', CASE WHEN c.id IS NOT NULL THEN to_jsonb(c.*) ELSE NULL END,
           'source', CASE WHEN ls.id IS NOT NULL THEN to_jsonb(ls.*) ELSE NULL END
         )
       ) ELSE NULL END AS lead,
       CASE WHEN cad.id IS NOT NULL THEN jsonb_build_object(
         'id', cad.id,
         'name', cad.name,
         'is_active', cad.is_active,
         'steps', COALESCE((
           SELECT jsonb_agg(
             to_jsonb(cs.*) || jsonb_build_object(
               'resource', CASE WHEN r.id IS NOT NULL THEN to_jsonb(r.*) ELSE NULL END
             )
             ORDER BY cs.step_order ASC
           )
           FROM cadence_steps cs
           LEFT JOIN resources r ON r.id = cs.resource_id
           WHERE cs.cadence_id = cad.id
         ), '[]'::jsonb)
       ) ELSE NULL END AS cadence
     FROM cadence_enrollments ce
     LEFT JOIN leads l ON l.id = ce.lead_id
     LEFT JOIN companies c ON c.id = l.company_id
     LEFT JOIN lead_sources ls ON ls.id = l.source_id
     LEFT JOIN cadences cad ON cad.id = ce.cadence_id
     WHERE ce.status = 'active' AND ce.next_run_at <= $1
     ORDER BY ce.next_run_at ASC
     LIMIT 100`,
    [nowIso]
  );

  if (candidateEnrollments.length === 0) {
    return {
      ok: true,
      processed: 0,
      quota,
      argTime: getArgentinaNowParts(now).dateTimeStr,
      message: "No hay pasos pendientes de envío en este momento.",
      results: [] as BatchResultItem[],
    };
  }

  const results: BatchResultItem[] = [];
  let emailsHandledInBatch = 0;
  let actualEmailsSent = 0;
  let skippedByScheduleCount = 0;
  let dryRunOmittedPreviewCount = 0;

  for (let i = 0; i < candidateEnrollments.length; i++) {
    if (!dryRun && emailsHandledInBatch >= maxToProcess) {
      break;
    }

    const enrollment = candidateEnrollments[i];
    const lead = enrollment.lead;
    const cadence = enrollment.cadence;
    const source = lead?.source;
    const baseName = source?.name || "Sin base";

    if (!lead || !cadence || !cadence.is_active) {
      continue;
    }

    const leadName =
      [lead.first_name, lead.last_name].filter(Boolean).join(" ").trim() ||
      undefined;
    const companyLine =
      [lead.company?.name, lead.company?.country]
        .filter(Boolean)
        .join(" · ") || undefined;
    const cadenceName = cadence.name || undefined;

    const steps = [...(cadence.steps || [])].sort(
      (a: any, b: any) => a.step_order - b.step_order
    );
    const currentStep = steps.find(
      (s: any) => s.step_order === enrollment.current_step_order
    );

    // Verificar pausa por base y ventana horaria en Argentina (si no es force)
    if (!force) {
      const isBasePaused = Boolean(source?.is_sending_paused);
      const scheduleCfg: ScheduleWindowConfig = source?.use_custom_schedule
        ? {
            active_days: source.active_days ?? [1, 2, 3, 4, 5],
            send_window_start: source.send_window_start ?? "09:00",
            send_window_end: source.send_window_end ?? "18:00",
          }
        : globalSchedule;
      const windowCheck = isWithinArgentinaSchedule(scheduleCfg, now);

      if (isBasePaused || !windowCheck.allowed) {
        skippedByScheduleCount++;
        if (dryRun && currentStep && dryRunOmittedPreviewCount < 25) {
          dryRunOmittedPreviewCount++;
          const previewSubject =
            currentStep.channel === "email"
              ? renderEmailTemplate({
                  subject:
                    currentStep.template_subject ||
                    `Colaboración B2B — ${cadence.name}`,
                  body: currentStep.template_body,
                  lead,
                  resource: currentStep.resource,
                  includeUnsubscribeFooter: false,
                }).subject
              : currentStep.template_subject || `Paso manual (${currentStep.channel})`;

          results.push({
            leadEmail: lead.email,
            leadName,
            companyLine,
            cadenceName,
            subject: previewSubject,
            baseName,
            status: isBasePaused
              ? "skipped_paused_base"
              : "skipped_outside_schedule",
            stepOrder: currentStep.step_order,
          });
        }
        continue;
      }
    }

    // En simulación, si ya cubrimos el cupo de esta tanda, no sumamos más envíos listos
    if (dryRun && emailsHandledInBatch >= maxToProcess) {
      continue;
    }

    // Verificar si el lead fue suprimido, rebotado o ya respondió
    const { rows: suppressedRows } = await query<{ reason: string }>(
      "SELECT reason FROM suppression_list WHERE email = $1 LIMIT 1",
      [lead.email.toLowerCase().trim()]
    );
    const suppressed = suppressedRows[0];

    if (
      suppressed ||
      ["replied", "bounced", "unsubscribed"].includes(lead.status) ||
      ["invalid_mx", "role_blocked", "suppressed"].includes(lead.validation_status)
    ) {
      if (!dryRun) {
        await query(
          "UPDATE cadence_enrollments SET status = 'paused', updated_at = now() WHERE id = $1",
          [enrollment.id]
        );
      }
      results.push({
        leadEmail: lead.email,
        leadName,
        companyLine,
        cadenceName,
        baseName,
        status: "skipped_protected",
        stepOrder: enrollment.current_step_order,
        note: suppressed
          ? `En blacklist (${suppressed.reason})`
          : `Estado protegido (${lead.status})`,
      });
      continue;
    }

    if (!currentStep) {
      if (!dryRun) {
        await query(
          "UPDATE cadence_enrollments SET status = 'completed', updated_at = now() WHERE id = $1",
          [enrollment.id]
        );
        if (lead.status === "in_sequence") {
          await query(
            "UPDATE leads SET status = 'unresponsive', updated_at = now() WHERE id = $1",
            [lead.id]
          );
        }
      }
      continue;
    }

    if (currentStep.channel !== "email") {
      results.push({
        leadEmail: lead.email,
        leadName,
        companyLine,
        cadenceName,
        subject: `Paso manual (${currentStep.channel})`,
        baseName,
        status: "awaiting_manual_step",
        stepOrder: currentStep.step_order,
        note: `Paso manual (${currentStep.channel})`,
      });
      continue;
    }

    const sendPlainText = warmupRow?.send_plain_text ?? true;
    const includeUnsubscribe = Boolean(warmupRow?.include_unsubscribe_footer);

    const rendered = renderEmailTemplate({
      subject: currentStep.template_subject || `Colaboración B2B — ${cadence.name}`,
      body: currentStep.template_body,
      lead,
      resource: currentStep.resource,
      includeUnsubscribeFooter: includeUnsubscribe,
    });

    const loggedBody = sendPlainText ? rendered.text : rendered.html;

    emailsHandledInBatch++;

    if (dryRun) {
      results.push({
        leadEmail: lead.email,
        leadName,
        companyLine,
        cadenceName,
        subject: rendered.subject,
        baseName,
        status: "dry_run_ready",
        stepOrder: currentStep.step_order,
        note: `Asunto: ${rendered.subject} (${sendPlainText ? "Texto Plano" : "HTML"})`,
      });
      continue;
    }

    try {
      const envFrom = process.env.RESEND_FROM_EMAIL;
      const effectiveFrom =
        warmupRow?.sender_email && warmupRow.sender_email !== "info@latincoming.com"
          ? warmupRow.sender_email
          : envFrom || warmupRow?.sender_email || DEFAULT_FROM_EMAIL;

      const effectiveReplyTo =
        warmupRow &&
        warmupRow.reply_to_email !== null &&
        warmupRow.reply_to_email !== undefined
          ? warmupRow.reply_to_email.trim() || null
          : DEFAULT_REPLY_TO_EMAIL || null;

      const sent = await sendEmailSafe({
        to: lead.email,
        subject: rendered.subject,
        text: rendered.text,
        html: sendPlainText ? undefined : rendered.html,
        from: effectiveFrom,
        replyTo: effectiveReplyTo,
        headers: includeUnsubscribe
          ? {
              "List-Unsubscribe": `<${rendered.unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : undefined,
        tags: [
          { name: "lead_id", value: lead.id },
          { name: "cadence_id", value: cadence.id },
          { name: "step_order", value: String(currentStep.step_order) },
        ],
      });

      await query(
        `INSERT INTO outreach_logs
           (lead_id, cadence_step_id, channel, subject, message_body, resend_email_id, status, sent_at)
         VALUES ($1, $2, 'email', $3, $4, $5, 'sent', now())`,
        [lead.id, currentStep.id, rendered.subject, loggedBody, sent?.id || null]
      );

      const nextStep = steps.find(
        (s: any) => s.step_order === currentStep.step_order + 1
      );

      if (nextStep) {
        const nextRunAt = new Date(
          Date.now() + (nextStep.delay_days || 1) * 24 * 60 * 60 * 1000
        ).toISOString();

        await query(
          `UPDATE cadence_enrollments
           SET current_step_order = $1,
               last_contacted_at = now(),
               next_run_at = $2,
               updated_at = now()
           WHERE id = $3`,
          [nextStep.step_order, nextRunAt, enrollment.id]
        );
      } else {
        await query(
          `UPDATE cadence_enrollments
           SET status = 'completed',
               last_contacted_at = now(),
               updated_at = now()
           WHERE id = $1`,
          [enrollment.id]
        );
      }

      actualEmailsSent++;
      results.push({
        leadEmail: lead.email,
        baseName,
        status: "sent",
        stepOrder: currentStep.step_order,
        resendId: sent?.id,
      });

      if (!skipDelay && emailsHandledInBatch < maxToProcess && i < candidateEnrollments.length - 1) {
        const delayMs = getRandomEmailDelayMs(minDelay, maxDelay);
        await sleep(delayMs);
      }
    } catch (sendErr: any) {
      await query(
        `INSERT INTO outreach_logs
           (lead_id, cadence_step_id, channel, subject, message_body, status, error_message, sent_at)
         VALUES ($1, $2, 'email', $3, $4, 'failed', $5, now())`,
        [
          lead.id,
          currentStep.id,
          rendered.subject,
          loggedBody,
          sendErr?.message || "Error de envío",
        ]
      );

      results.push({
        leadEmail: lead.email,
        baseName,
        status: "failed",
        stepOrder: currentStep.step_order,
        note: sendErr?.message,
      });
    }
  }

  // Actualizar timestamp de última tanda real
  if (!dryRun && actualEmailsSent > 0) {
    if (warmupRow?.id) {
      await query(
        "UPDATE domain_warmup_settings SET last_batch_run_at = now(), updated_at = now() WHERE id = $1",
        [warmupRow.id]
      );
    } else {
      await query(
        `INSERT INTO domain_warmup_settings (sender_email, current_daily_limit, target_daily_limit, last_batch_run_at)
         VALUES ($1, $2, 30, now())`,
        [process.env.RESEND_FROM_EMAIL || "info@latincoming.com", dailyLimit]
      );
    }
  }

  return {
    ok: true,
    dryRun,
    argTime: getArgentinaNowParts(now).dateTimeStr,
    processed: dryRun ? emailsHandledInBatch : results.length,
    skippedByScheduleCount,
    quotaBeforeRun: quota,
    results,
  };
}
