import { query } from "./db";

export interface WarmupConfig {
  initialDailyLimit: number;
  maxDailyLimit: number;
  weeklyIncrement: number;
  minDelaySeconds: number;
  maxDelaySeconds: number;
}

export const DEFAULT_WARMUP_CONFIG: WarmupConfig = {
  initialDailyLimit: parseInt(process.env.MAX_DAILY_EMAILS || "30", 10),
  maxDailyLimit: 150,
  weeklyIncrement: 10,
  minDelaySeconds: parseInt(process.env.MIN_SECONDS_BETWEEN_EMAILS || "45", 10),
  maxDelaySeconds: parseInt(process.env.MAX_SECONDS_BETWEEN_EMAILS || "120", 10),
};

/**
 * Calcula un delay aleatorio en milisegundos entre minDelaySeconds y maxDelaySeconds
 * para simular un envío humano y evitar patrones algorítmicos que alerten a los filtros antispam.
 */
export function getRandomEmailDelayMs(
  minSeconds = DEFAULT_WARMUP_CONFIG.minDelaySeconds,
  maxSeconds = DEFAULT_WARMUP_CONFIG.maxDelaySeconds
): number {
  const min = Math.min(minSeconds, maxSeconds);
  const max = Math.max(minSeconds, maxSeconds);
  const delaySec = Math.floor(Math.random() * (max - min + 1)) + min;
  return delaySec * 1000;
}

/**
 * Retorna la cantidad recomendada de correos según la semana de vida de la cuenta (Warmup Ramp-up)
 */
export function getRecommendedDailyLimit(weekNumber: number): number {
  const { initialDailyLimit, maxDailyLimit, weeklyIncrement } = DEFAULT_WARMUP_CONFIG;
  const calculated = initialDailyLimit + Math.max(0, weekNumber - 1) * weeklyIncrement;
  return Math.min(calculated, maxDailyLimit);
}

export interface LimitCheckResult {
  canSend: boolean;
  emailsSentToday: number;
  dailyLimit: number;
  remainingToday: number;
  reason?: string;
}

/**
 * Comprueba si el sistema ha alcanzado la cuota de envío de las últimas 24 horas
 * consultando la tabla `outreach_logs` en PostgreSQL.
 */
export async function checkDailyEmailQuota(
  customLimit?: number
): Promise<LimitCheckResult> {
  const dailyLimit = customLimit ?? DEFAULT_WARMUP_CONFIG.initialDailyLimit;

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  try {
    const { rows } = await query<{ count: number }>(
      `SELECT COUNT(*)::int AS count
       FROM outreach_logs
       WHERE channel = 'email' AND status != 'failed' AND sent_at >= $1`,
      [twentyFourHoursAgo]
    );

    const emailsSentToday = rows[0]?.count || 0;
    const remainingToday = Math.max(0, dailyLimit - emailsSentToday);
    const canSend = emailsSentToday < dailyLimit;

    return {
      canSend,
      emailsSentToday,
      dailyLimit,
      remainingToday,
      reason: canSend
        ? undefined
        : `Límite diario de calentamiento alcanzado (${emailsSentToday}/${dailyLimit}). Pausando envíos hasta que pasen 24 horas para proteger la reputación del dominio.`,
    };
  } catch (err) {
    console.error("[Email-Limits] Error al consultar outreach_logs:", err);
    return {
      canSend: false,
      emailsSentToday: dailyLimit,
      dailyLimit,
      remainingToday: 0,
      reason: "Error al verificar la cuota de envíos.",
    };
  }
}
