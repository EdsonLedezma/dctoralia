import { AppointmentStatus, type Prisma } from "@prisma/client";
import { appointmentInterval } from "../availability/availability";
import {
  calendarDay,
  clinicBoundary,
  localDate,
  shiftDay,
} from "../availability/clinic-time";
import { timeToMinutes } from "../appointments/appointment-time";

export function reportBounds(
  startDate: string,
  endDate: string,
  timezone: string,
) {
  const firstDay = localDate(startDate);
  const lastDay = localDate(endDate);
  if (
    !firstDay ||
    !lastDay ||
    firstDay > lastDay ||
    lastDay >= shiftDay(firstDay, 366)
  )
    return null;
  const nextDay = shiftDay(lastDay, 1);
  const from = clinicBoundary(startDate, 0, timezone);
  const until = clinicBoundary(calendarDay(nextDay), 0, timezone);
  return from && until ? { firstDay, nextDay, from, until } : null;
}

type Interval = { start: number; end: number };
const minute = 60_000;
export const ratio = (numerator: number, denominator: number) =>
  denominator ? numerator / denominator : null;

function union(intervals: readonly Interval[]) {
  const merged: Interval[] = [];
  for (const interval of [...intervals].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && last.end >= interval.start)
      last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

function minutes(intervals: readonly Interval[]) {
  return intervals.reduce(
    (total, interval) => total + (interval.end - interval.start) / minute,
    0,
  );
}

function clip(interval: Interval, bounds: Interval): Interval[] {
  const start = Math.max(interval.start, bounds.start);
  const end = Math.min(interval.end, bounds.end);
  return start < end ? [{ start, end }] : [];
}

export function scheduleMinutes(
  blocks: readonly { dayOfWeek: number; startTime: string; endTime: string }[],
  exceptions: readonly { startsAt: Date; endsAt: Date }[],
  bounds: NonNullable<ReturnType<typeof reportBounds>>,
  timezone: string,
) {
  const blocked = union(
    exceptions.map(({ startsAt, endsAt }) => ({
      start: +startsAt,
      end: +endsAt,
    })),
  );
  let total = 0;
  for (
    let day = bounds.firstDay;
    day < bounds.nextDay;
    day = shiftDay(day, 1)
  ) {
    const intervals = union(
      blocks.flatMap((block) => {
        if (block.dayOfWeek !== day.getUTCDay()) return [];
        const startMinute = timeToMinutes(block.startTime);
        const endMinute = timeToMinutes(block.endTime);
        if (startMinute === null || endMinute === null) return [];
        const start = clinicBoundary(calendarDay(day), startMinute, timezone);
        const end = clinicBoundary(calendarDay(day), endMinute, timezone);
        return start && end && start < end
          ? [{ start: +start, end: +end }]
          : [];
      }),
    );
    total +=
      minutes(intervals) -
      minutes(
        intervals.flatMap((interval) =>
          blocked.flatMap((exception) => clip(exception, interval)),
        ),
      );
  }
  return total;
}

type Cancellation = {
  occurredAt: Date;
  scheduledAt: Date | null;
  scheduledTime: string | null;
  metadata: Prisma.JsonValue;
};

type ReportAppointment = {
  id: string;
  doctorId: string;
  patientId: string;
  date: Date;
  time: string;
  duration: number;
  status: AppointmentStatus;
  createdAt: Date;
};

function noticeHours(metadata: Prisma.JsonValue) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    return null;
  return typeof metadata.cancellationNoticeHours === "number"
    ? metadata.cancellationNoticeHours
    : null;
}

export function appointmentMetrics({
  appointments,
  cancellations,
  thresholds,
  previousPatients,
  bounds,
  timezone,
  now,
}: {
  appointments: readonly ReportAppointment[];
  cancellations: ReadonlyMap<string, Cancellation>;
  thresholds: ReadonlyMap<string, number>;
  previousPatients: ReadonlySet<string>;
  bounds: NonNullable<ReturnType<typeof reportBounds>>;
  timezone: string;
  now: Date;
}) {
  const statuses = {
    PENDING: 0,
    CONFIRMED: 0,
    COMPLETED: 0,
    CANCELLED: 0,
    NO_SHOW: 0,
  } satisfies Record<AppointmentStatus, number>;
  const seen = new Set<string>();
  const occupancy = new Map<string, Interval[]>();
  let lateCancellations = 0;
  let due = 0;
  let noShows = 0;
  let leadMinutes = 0;
  let leadCount = 0;
  const range = { start: +bounds.from, end: +bounds.until };

  for (const appointment of appointments) {
    const interval = appointmentInterval(appointment, timezone);
    if (interval && appointment.status !== AppointmentStatus.CANCELLED) {
      const reserved = occupancy.get(appointment.doctorId) ?? [];
      reserved.push(...clip(interval, range));
      occupancy.set(appointment.doctorId, reserved);
    }
    if (
      appointment.date < bounds.firstDay ||
      appointment.date >= bounds.nextDay
    )
      continue;
    statuses[appointment.status]++;
    if (appointment.status === AppointmentStatus.COMPLETED)
      seen.add(appointment.patientId);
    if (appointment.status === AppointmentStatus.CANCELLED) {
      const cancellation = cancellations.get(appointment.id);
      const threshold = cancellation
        ? (noticeHours(cancellation.metadata) ??
          thresholds.get(appointment.doctorId) ??
          0)
        : 0;
      const cancelledInterval =
        cancellation?.scheduledAt && cancellation.scheduledTime
          ? appointmentInterval(
              {
                date: cancellation.scheduledAt,
                time: cancellation.scheduledTime,
                duration: appointment.duration,
              },
              timezone,
            )
          : interval;
      if (
        cancellation &&
        cancelledInterval &&
        threshold > 0 &&
        +cancellation.occurredAt >
          cancelledInterval.start - threshold * 60 * minute
      )
        lateCancellations++;
      continue;
    }
    if (!interval) continue;
    if (interval.end <= +now) {
      due++;
      if (appointment.status === AppointmentStatus.NO_SHOW) noShows++;
    }
    leadMinutes +=
      Math.max(0, interval.start - +appointment.createdAt) / minute;
    leadCount++;
  }
  const newPatients = [...seen].filter(
    (id) => !previousPatients.has(id),
  ).length;
  return {
    statuses,
    due,
    noShows,
    noShowRate: ratio(noShows, due),
    lateCancellations,
    newPatients,
    returningPatients: seen.size - newPatients,
    reservedMinutes: [...occupancy.values()].reduce(
      (total, intervals) => total + minutes(union(intervals)),
      0,
    ),
    averageWaitMinutes: ratio(leadMinutes, leadCount),
  };
}
