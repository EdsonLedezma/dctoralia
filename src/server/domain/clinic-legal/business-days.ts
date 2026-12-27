const DAY = 86_400_000;

/** Calendar dates are stored at UTC midnight. Convert the event instant in the clinic's timezone first. */
export function localDate(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(instant);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00Z`);
}

export function addBusinessDays(date: Date, count: number, extraDates: readonly string[] = []) {
  const day = new Date(date);
  for (let added = 0; added < count;) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (isBusinessDay(day, extraDates)) added++;
  }
  return day;
}

/** Recurring federal non-working days. Election and other applicable holidays are supplied separately. */
export function isBusinessDay(date: Date, extraDates: readonly string[] = []) {
  const day = date.getUTCDate();
  const month = date.getUTCMonth() + 1;
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const iso = date.toISOString().slice(0, 10);
  if (extraDates.includes(iso) || ["01-01", "05-01", "09-16", "12-25"].includes(iso.slice(5))) return false;
  if (month === 10 && day === 1 && (date.getUTCFullYear() - 2024) % 6 === 0) return false;
  return weekday !== 1 || !(
    (month === 2 && day <= 7) ||
    (month === 3 && day >= 15 && day <= 21) ||
    (month === 11 && day >= 15 && day <= 21)
  );
}

export type DeadlineAlert = "OVERDUE" | "DUE_SOON";

export function deadlineAlert(due: Date, today: Date, extraDates: readonly string[] = []): DeadlineAlert | null {
  if (due < today) return "OVERDUE";
  if (due <= addBusinessDays(today, 3, extraDates)) return "DUE_SOON";
  return null;
}

export function plusCalendarDays(value: Date, count: number) {
  return new Date(value.getTime() + count * DAY);
}

