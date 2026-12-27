import type { AppointmentStatus } from "@prisma/client";
import {
  calendarDay,
  clinicToday,
  zonedParts,
} from "../availability/clinic-time";

type WorkdayAppointment = {
  date: Date;
  time: string;
  status: AppointmentStatus;
  patientId: string;
};

/** Appointment.date stores a calendar day in UTC; time is local to the clinic. */
export function getDoctorWorkday<T extends WorkdayAppointment>(
  appointments: readonly T[],
  now: Date,
  timezone: string,
) {
  const today = clinicToday(now, timezone);
  const { hour, minute } = zonedParts(now, timezone);
  const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const calendarDate = (appointment: T) => calendarDay(appointment.date);
  const active = (appointment: T) =>
    appointment.status === "PENDING" || appointment.status === "CONFIRMED";
  const todayAppointments = appointments
    .filter(
      (appointment) =>
        active(appointment) && calendarDate(appointment) === today,
    )
    .sort((a, b) => a.time.localeCompare(b.time));
  const upcomingAppointments = appointments
    .filter(
      (appointment) => active(appointment) && calendarDate(appointment) > today,
    )
    .sort(
      (a, b) =>
        calendarDate(a).localeCompare(calendarDate(b)) ||
        a.time.localeCompare(b.time),
    )
    .slice(0, 4);
  return {
    todayAppointments,
    upcomingAppointments,
    nextToday: todayAppointments.find(
      (appointment) => appointment.time >= time,
    ),
    pendingCount: appointments.filter(
      (appointment) => appointment.status === "PENDING",
    ).length,
    completedThisMonth: appointments.filter(
      (appointment) =>
        appointment.status === "COMPLETED" &&
        calendarDate(appointment).slice(0, 7) === today.slice(0, 7),
    ).length,
    activePatients: new Set(
      appointments
        .filter((appointment) => appointment.status !== "CANCELLED")
        .map((appointment) => appointment.patientId),
    ).size,
  };
}
