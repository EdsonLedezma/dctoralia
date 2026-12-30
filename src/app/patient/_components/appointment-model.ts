import type { RouterOutputs } from "~/trpc/react";

export type PatientAppointment = NonNullable<
  RouterOutputs["appointments"]["getById"]["result"]
>;

const DEFAULT_ZONE = "America/Mexico_City";

export const appointmentDay = (appointment: { date: Date | string }) =>
  new Date(appointment.date).toISOString().slice(0, 10);

export function clinicDay(now: Date, timeZone = DEFAULT_ZONE) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function clinicTime(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
}

type Schedule = {
  date: Date | string;
  time: string;
  status: string;
  timezone?: string | null;
  changePolicy?: {
    start: Date;
    deadline: Date | null;
    phone?: string | null;
  } | null;
};

/** Pending or confirmed, and its start is still ahead in the clinic's clock. */
export function isUpcoming(appointment: Schedule, now: Date) {
  if (!["PENDING", "CONFIRMED"].includes(appointment.status)) return false;
  if (appointment.changePolicy) return appointment.changePolicy.start > now;
  const zone = appointment.timezone ?? DEFAULT_ZONE;
  const day = appointmentDay(appointment);
  const today = clinicDay(now, zone);
  return (
    day > today || (day === today && appointment.time > clinicTime(now, zone))
  );
}

/** What the clinic's policy lets the patient do without calling. */
export function appointmentOptions(
  appointment: Schedule & {
    payments: ReadonlyArray<{ voidedAt: Date | null }>;
  },
  now: Date,
) {
  const upcoming = isUpcoming(appointment, now);
  const deadline = appointment.changePolicy?.deadline;
  const late = Boolean(deadline && now > deadline);
  const paidOnline = appointment.payments.some((payment) => !payment.voidedAt);
  return {
    upcoming,
    paidOnline,
    canReschedule: upcoming && !late,
    canCancel: upcoming && (!late || paidOnline),
    /** Cancelling now keeps the deposit in the clinic. */
    losesDeposit: upcoming && late && paidOnline,
    mustCall: upcoming && late,
  };
}

export const byStart = (
  a: { date: Date | string; time: string },
  b: { date: Date | string; time: string },
) =>
  new Date(a.date).getTime() - new Date(b.date).getTime() ||
  a.time.localeCompare(b.time);

export const statusLabels: Record<string, string> = {
  PENDING: "Por confirmar",
  CONFIRMED: "Confirmada",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
  NO_SHOW: "No asististe",
};

const format = (value: Date | string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-MX", { ...options, timeZone: "UTC" }).format(
    new Date(value),
  );
/** "Domingo 3 de enero"; the year appears only when it could be unclear. */
export function longDay(value: Date | string, now = new Date()) {
  const text = format(value, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(Math.abs(new Date(value).getTime() - now.getTime()) > 180 * 864e5 && {
      year: "numeric",
    }),
  }).replace(",", "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
export const dayNumber = (value: Date | string) =>
  format(value, { day: "numeric" });
export const shortMonth = (value: Date | string) =>
  format(value, { month: "short" }).replace(".", "");

export function relativeDay(value: Date | string, now: Date, zone?: string) {
  const days = Math.round(
    (Date.parse(`${appointmentDay({ date: value })}T00:00:00Z`) -
      Date.parse(`${clinicDay(now, zone)}T00:00:00Z`)) /
      864e5,
  );
  if (days === 0) return "Hoy";
  if (days === 1) return "Mañana";
  return days > 1 ? `En ${days} días` : null;
}

export function appointmentPlace(appointment: {
  modality: string;
  locationName?: string | null;
  locationAddress?: string | null;
  locationLatitude?: number | null;
  locationLongitude?: number | null;
}) {
  if (appointment.modality === "VIDEO")
    return { label: "Consulta por video", mapsUrl: null };
  if (!appointment.locationAddress) return null;
  const target =
    appointment.locationLatitude != null &&
    appointment.locationLongitude != null
      ? `${appointment.locationLatitude},${appointment.locationLongitude}`
      : appointment.locationAddress;
  return {
    label: appointment.locationName ?? appointment.locationAddress,
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`,
  };
}
