import {
  localTimeToUtc,
  zonedParts,
} from "~/server/domain/messaging/appointment-reminders";
import { paymentMethods, type PaymentMethod } from "./payment-status";

export function parseDateKey(key: string): Date | null {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(key)) return null;
  const day = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(day.getTime()) &&
    day.toISOString().slice(0, 10) === key
    ? day
    : null;
}

export function clinicDateKey(instant: Date, timeZone: string) {
  const { year, month, day } = zonedParts(instant, timeZone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function cashCutBounds(appointmentDay: Date, timeZone: string) {
  const year = appointmentDay.getUTCFullYear();
  const month = appointmentDay.getUTCMonth();
  const day = appointmentDay.getUTCDate();
  const appointmentEnd = new Date(Date.UTC(year, month, day + 1));

  const midnight = (date: Date) => {
    const key = date.toISOString().slice(0, 10);
    const candidate = localTimeToUtc(
      {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        hour: 0,
        minute: 0,
      },
      timeZone,
    );
    if (
      clinicDateKey(candidate, timeZone) === key &&
      clinicDateKey(new Date(candidate.getTime() - 1), timeZone) < key
    ) {
      return candidate;
    }

    // A clock change can skip midnight. Find the first instant of the local day.
    let before = date.getTime() - 86_400_000;
    let after = date.getTime() + 86_400_000;
    while (after - before > 1) {
      const middle = Math.floor((before + after) / 2);
      if (clinicDateKey(new Date(middle), timeZone) < key) before = middle;
      else after = middle;
    }
    return new Date(after);
  };

  return {
    // Appointment.date encodes the booked calendar date in UTC; paidAt is an instant.
    appointments: { gte: appointmentDay, lt: appointmentEnd },
    payments: { gte: midnight(appointmentDay), lt: midnight(appointmentEnd) },
    month: {
      gte: midnight(new Date(Date.UTC(year, month, 1))),
      lt: midnight(new Date(Date.UTC(year, month + 1, 1))),
    },
  };
}

export function totalsByMethod(
  payments: { method: PaymentMethod; amountCents: number }[],
) {
  const totals: Record<PaymentMethod, number> = {
    EFECTIVO: 0,
    TARJETA: 0,
    TRANSFERENCIA: 0,
    OTRO: 0,
  };
  for (const payment of payments) totals[payment.method] += payment.amountCents;
  return {
    byMethod: totals,
    totalCents: paymentMethods.reduce(
      (total, method) => total + totals[method],
      0,
    ),
  };
}
