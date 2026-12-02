export const ARGENTINA_TIMEZONE = "America/Argentina/Buenos_Aires";

export interface ScheduleWindowConfig {
  active_days: number[]; // 1 = Lunes .. 7 = Domingo
  send_window_start: string; // "HH:MM"
  send_window_end: string; // "HH:MM"
}

export interface ArgentinaNowParts {
  weekday: number; // 1 = Lunes .. 7 = Domingo
  hour: number;
  minute: number;
  totalMinutes: number;
  timeStr: string; // "HH:MM"
  dateTimeStr: string; // "DD/MM/YYYY HH:MM"
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function parseTimeToMinutes(hhmm: string | null | undefined, fallbackMinutes: number): number {
  if (!hhmm || typeof hhmm !== "string") return fallbackMinutes;
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackMinutes;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallbackMinutes;
  }
  return h * 60 + m;
}

export function getArgentinaNowParts(date: Date = new Date()): ArgentinaNowParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: ARGENTINA_TIMEZONE,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";

  const weekdayStr = get("weekday");
  const weekday = WEEKDAY_MAP[weekdayStr] || 1;
  let hour = Number(get("hour"));
  if (hour === 24) hour = 0;
  const minute = Number(get("minute"));
  const day = get("day");
  const month = get("month");
  const year = get("year");

  const pad = (n: number) => String(n).padStart(2, "0");
  const timeStr = `${pad(hour)}:${pad(minute)}`;

  return {
    weekday,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
    timeStr,
    dateTimeStr: `${day}/${month}/${year} ${timeStr} ART`,
  };
}

/**
 * Evalúa si la hora actual en Argentina (UTC-3) cae dentro de los días y ventana horaria.
 * Soporta ventanas normales (ej. 09:00 -> 18:00) y ventanas que cruzan medianoche
 * (ej. 22:00 -> 05:00 para Sudeste Asiático / Oceanía en hora Argentina).
 */
export function isWithinArgentinaSchedule(
  config: ScheduleWindowConfig,
  date: Date = new Date()
): { allowed: boolean; reason?: string; argTimeStr: string } {
  const now = getArgentinaNowParts(date);
  const activeDays =
    Array.isArray(config.active_days) && config.active_days.length > 0
      ? config.active_days
      : [1, 2, 3, 4, 5];

  const startMins = parseTimeToMinutes(config.send_window_start, 9 * 60);
  const endMins = parseTimeToMinutes(config.send_window_end, 18 * 60);

  // Ventana 24h si inicio == fin
  if (startMins === endMins) {
    if (!activeDays.includes(now.weekday)) {
      return {
        allowed: false,
        reason: `Día no habilitado en agenda (${now.timeStr} ART)`,
        argTimeStr: now.timeStr,
      };
    }
    return { allowed: true, argTimeStr: now.timeStr };
  }

  // Ventana diurna normal (ej. 09:00 -> 18:00)
  if (startMins < endMins) {
    if (!activeDays.includes(now.weekday)) {
      return {
        allowed: false,
        reason: `Día no habilitado en agenda (${now.timeStr} ART)`,
        argTimeStr: now.timeStr,
      };
    }
    const inWindow = now.totalMinutes >= startMins && now.totalMinutes < endMins;
    return inWindow
      ? { allowed: true, argTimeStr: now.timeStr }
      : {
          allowed: false,
          reason: `Fuera de ventana ${config.send_window_start}–${config.send_window_end} ART (ahora ${now.timeStr} ART)`,
          argTimeStr: now.timeStr,
        };
  }

  // Ventana nocturna que cruza medianoche (ej. 22:00 -> 05:00 ART)
  if (now.totalMinutes >= startMins) {
    if (!activeDays.includes(now.weekday)) {
      return {
        allowed: false,
        reason: `Día no habilitado en agenda (${now.timeStr} ART)`,
        argTimeStr: now.timeStr,
      };
    }
    return { allowed: true, argTimeStr: now.timeStr };
  }

  if (now.totalMinutes < endMins) {
    const prevWeekday = now.weekday === 1 ? 7 : now.weekday - 1;
    if (!activeDays.includes(prevWeekday)) {
      return {
        allowed: false,
        reason: `Turno nocturno del día anterior no habilitado (${now.timeStr} ART)`,
        argTimeStr: now.timeStr,
      };
    }
    return { allowed: true, argTimeStr: now.timeStr };
  }

  return {
    allowed: false,
    reason: `Fuera de ventana ${config.send_window_start}–${config.send_window_end} ART (ahora ${now.timeStr} ART)`,
    argTimeStr: now.timeStr,
  };
}
