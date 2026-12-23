export type LocalParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

const formatters = new Map<string, Intl.DateTimeFormat>();

export function zonedParts(date: Date, timeZone: string): LocalParts {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export function localTimeToUtc(parts: LocalParts, timeZone: string): Date {
  const target = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
  );
  let candidate = target;
  // Correct the UTC guess against the requested IANA timezone, including DST.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = zonedParts(new Date(candidate), timeZone);
    const represented = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
    );
    const difference = target - represented;
    if (difference === 0) break;
    candidate += difference;
  }
  return new Date(candidate);
}

export function resolveTimeZone(value: string | null | undefined): string {
  if (value) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return value;
    } catch {
      // Fall through to the product's Mexico default for invalid legacy values.
    }
  }
  return "America/Mexico_City";
}

export function appointmentTimeZone({
  clinic,
  doctor,
  location,
}: {
  clinic: { timezone: string } | null;
  doctor: { clinic: { timezone: string } | null };
  location: { timezone: string | null } | null;
}): string {
  // The shared availability engine books local times in the clinic's zone.
  return resolveTimeZone(
    clinic?.timezone ?? doctor.clinic?.timezone ?? location?.timezone,
  );
}

export function clockTime(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function calendarDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function localDate(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(day.getTime()) && calendarDay(day) === date
    ? day
    : null;
}

export function bookingDeadline(now: Date): Date {
  return new Date(now.getTime() + 90 * 86400_000);
}

export function shiftDay(date: Date, days: number): Date {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
}

export function clinicToday(now: Date, timezone: string): string {
  const { year, month, day } = zonedParts(now, timezone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Appointments store a date label and local time, so repeated hours use one
 * deterministic instant, shared with reminders. Nonexistent times are invalid. */
export function clinicInstant(
  date: string,
  time: string,
  timezone: string,
): Date | null {
  const day = localDate(date);
  if (!day || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const parts = {
    year: day.getUTCFullYear(),
    month: day.getUTCMonth() + 1,
    day: day.getUTCDate(),
    hour: Number(time.slice(0, 2)),
    minute: Number(time.slice(3)),
  };
  const instant = localTimeToUtc(parts, timezone);
  const actual = zonedParts(instant, timezone);
  return actual.year === parts.year &&
    actual.month === parts.month &&
    actual.day === parts.day &&
    actual.hour === parts.hour &&
    actual.minute === parts.minute
    ? instant
    : null;
}

/** Move boundaries that fall in a DST gap to the first valid local minute. */
export function clinicBoundary(
  date: string,
  minute: number,
  timezone: string,
): Date | null {
  for (; minute < 1440; minute++) {
    const instant = clinicInstant(date, clockTime(minute), timezone);
    if (instant) return instant;
  }
  return null;
}
