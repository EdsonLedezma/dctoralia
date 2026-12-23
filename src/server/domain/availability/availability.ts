import { timeToMinutes } from "../appointments/appointment-time";
import {
  calendarDay,
  clinicBoundary,
  clinicInstant,
  clockTime,
  localDate,
  shiftDay,
} from "./clinic-time";

type Block = { dayOfWeek: number; startTime: string; endTime: string };
type Appointment = { date: Date; time: string; duration: number };
type Exception = { startsAt: Date; endsAt: Date };
type Interval = { start: number; end: number };

export function intersects(a: Interval, b: Interval): boolean {
  return a.start < b.end && a.end > b.start;
}

export function appointmentInterval(
  appointment: Appointment,
  timezone: string,
): Interval | null {
  const start = clinicInstant(
    calendarDay(appointment.date),
    appointment.time,
    timezone,
  )?.getTime();
  return start === undefined
    ? null
    : { start, end: start + appointment.duration * 60_000 };
}

export function calculateAvailability<T extends Block>({
  blocks,
  exceptions,
  appointments,
  duration,
  bufferMinutes,
  timezone,
  now,
  latest,
  startDate,
  endDate = startDate,
  candidateTime,
  firstAvailable,
}: {
  blocks: readonly T[];
  exceptions: readonly Exception[];
  appointments: readonly Appointment[];
  duration: number;
  bufferMinutes: number;
  timezone: string;
  now: Date;
  latest?: Date;
  startDate: string;
  endDate?: string;
  /** Validate a specific start, including existing appointments off the 15-minute grid. */
  candidateTime?: string;
  firstAvailable?: boolean;
}) {
  const slots: Array<{
    date: string;
    time: string;
    block: T;
    available: boolean;
  }> = [];
  if (!Number.isInteger(duration) || duration <= 0) return slots;
  const start = localDate(startDate);
  const end = localDate(endDate);
  if (!start || !end) return slots;
  const buffer = bufferMinutes * 60_000;
  const busy = appointments.flatMap((appointment) => {
    const interval = appointmentInterval(appointment, timezone);
    return interval
      ? [{ start: interval.start - buffer, end: interval.end + buffer }]
      : [];
  });
  const blocked = exceptions.map(({ startsAt, endsAt }) => ({
    start: startsAt.getTime(),
    end: endsAt.getTime(),
  }));
  const ordered = [...blocks].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  );
  const candidate =
    candidateTime === undefined ? null : timeToMinutes(candidateTime);
  if (candidateTime !== undefined && candidate === null) return slots;

  for (let day = start; day <= end; day = shiftDay(day, 1)) {
    const date = calendarDay(day);
    for (const block of ordered) {
      if (block.dayOfWeek !== day.getUTCDay()) continue;
      const lower = timeToMinutes(block.startTime);
      const upper = timeToMinutes(block.endTime);
      if (lower === null || upper === null || upper <= lower) continue;
      // A boundary in a DST gap advances to the next valid local minute.
      const startsAt = clinicBoundary(date, lower, timezone);
      const endsAt = clinicBoundary(date, upper, timezone);
      if (!startsAt || !endsAt) continue;
      const step = candidate === null ? 15 : upper - lower;
      for (
        let minute = candidate ?? lower;
        minute >= lower && minute < upper;
        minute += step
      ) {
        const time = clockTime(minute);
        const instant = clinicInstant(date, time, timezone);
        if (
          !instant ||
          instant < startsAt ||
          instant <= now ||
          (latest && instant > latest)
        )
          continue;
        const interval = {
          start: instant.getTime(),
          end: instant.getTime() + duration * 60_000,
        };
        if (
          interval.end > endsAt.getTime() ||
          blocked.some((range) => intersects(interval, range))
        )
          continue;
        const available = !busy.some((range) => intersects(interval, range));
        if (!available && firstAvailable) continue;
        slots.push({ date, time, block, available });
        if (firstAvailable) return slots;
      }
    }
  }
  return slots;
}
