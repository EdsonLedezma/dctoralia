import { z } from "zod";
import { timeToMinutes } from "../appointments/appointment-time";
import { localDate, shiftDay } from "../availability/clinic-time";

export const waitlistDate = z
  .string()
  .refine((value) => localDate(value) !== null, "Fecha inválida.");
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const windowSchema = z
  .object({ start: clock, end: clock.or(z.literal("24:00")) })
  .refine(({ start, end }) => start < end, "La hora final debe ser posterior.");
export const waitlistWindows = z.array(windowSchema).max(3);
export const waitlistPreferences = z
  .object({
    startDate: waitlistDate,
    endDate: waitlistDate,
    windows: waitlistWindows,
    channel: z.enum(["APP", "SMS", "WHATSAPP"]),
  })
  .refine(({ startDate, endDate }) => {
    const first = localDate(startDate);
    return (
      first &&
      startDate <= endDate &&
      endDate < shiftDay(first, 90).toISOString().slice(0, 10)
    );
  }, "Elige un periodo de hasta 90 días.");

export function matchesPreferences(
  windows: unknown,
  time: string,
  duration: number,
): boolean {
  const parsed = waitlistWindows.safeParse(windows);
  const minute = timeToMinutes(time);
  if (!parsed.success || minute === null) return false;
  return (
    parsed.data.length === 0 ||
    parsed.data.some(({ start, end }) => {
      const upper = end === "24:00" ? 1440 : timeToMinutes(end);
      return time >= start && upper !== null && minute + duration <= upper;
    })
  );
}
