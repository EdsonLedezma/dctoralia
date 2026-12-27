import { createHash, randomBytes } from "node:crypto";

import { timeToMinutes } from "~/server/domain/appointments/appointment-time";

import {
  appointmentInstant,
  resolveTimeZone,
} from "~/server/domain/messaging/appointment-reminders";

export function calendarTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newCalendarToken() {
  return randomBytes(32).toString("base64url");
}

export function escapeIcsText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[;,]/g, (character) => "\\" + character)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

function foldIcsLine(line: string) {
  let result = "";
  let bytes = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

function timestamp(date: Date) {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

export function patientInitials(name: string) {
  return name
    .match(/[\p{L}][\p{L}\p{M}]*/gu)
    ?.slice(0, 4)
    .map((word) => word[0]?.toLocaleUpperCase("es-MX") + ".")
    .join(" ");
}

export type CalendarAppointment = {
  id: string;
  date: Date;
  time: string;
  duration: number;
  updatedAt: Date;
  status: "PENDING" | "CONFIRMED";
  patientName: string;
  locationName: string | null;
  timeZone: string | null;
  videoUrl?: string;
};

export function buildCalendarFeed(
  appointments: CalendarAppointment[],
  now = new Date(),
  horizon = new Date(now.getTime() + 90 * 86_400_000),
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Docallia//Agenda//ES",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Agenda Docallia",
  ];
  const upcoming = appointments
    .filter(
      ({ time, duration }) => timeToMinutes(time) !== null && duration > 0,
    )
    .map((appointment) => ({
      appointment,
      start: appointmentInstant(
        appointment.date,
        appointment.time,
        resolveTimeZone(appointment.timeZone),
      ),
    }))
    .filter(({ start }) => start >= now && start <= horizon)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  for (const { appointment, start } of upcoming) {
    const end = new Date(start.getTime() + appointment.duration * 60_000);
    const initials = patientInitials(appointment.patientName);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${calendarTokenHash(appointment.id)}@dopilot`,
      `DTSTAMP:${timestamp(appointment.updatedAt)}`,
      `DTSTART:${timestamp(start)}`,
      `DTEND:${timestamp(end)}`,
      `SUMMARY:${escapeIcsText(initials ? `Consulta – ${initials}` : "Consulta")}`,
      `STATUS:${appointment.status === "CONFIRMED" ? "CONFIRMED" : "TENTATIVE"}`,
      "CLASS:PRIVATE",
    );
    if (appointment.videoUrl) {
      lines.push(
        `URL:${appointment.videoUrl}`,
        `DESCRIPTION:${escapeIcsText("Consulta por video. Abre la sala: " + appointment.videoUrl)}`,
      );
    }
    if (appointment.locationName)
      lines.push(`LOCATION:${escapeIcsText(appointment.locationName)}`);
    lines.push("END:VEVENT");
  }
  return [...lines, "END:VCALENDAR", ""].map(foldIcsLine).join("\r\n");
}
