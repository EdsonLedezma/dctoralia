import { randomBytes } from "node:crypto";
import type {
  AppointmentStatus,
  GoogleCalendarConnection,
  GoogleCalendarJob,
  PrismaClient,
  ServiceModality,
} from "@prisma/client";
import { appointmentInterval } from "../availability/availability";
import { appointmentTimeZone } from "../availability/clinic-time";
import { patientInitials } from "../calendar-feed/ics";
import { appointmentVideoPath } from "../telemedicine/access";
import { videoEnabled } from "../telemedicine/modality";
import { GoogleEventGone, type GoogleClient } from "./google-client";

export function appointmentEvent(
  appointment: {
    id: string;
    date: Date;
    time: string;
    duration: number;
    status: AppointmentStatus;
    modality?: ServiceModality;
    patientName: string;
    locationName: string | null;
    locationAddress: string | null;
    timezone: string;
  },
  origin: string,
) {
  const interval = appointmentInterval(appointment, appointment.timezone);
  if (!interval || interval.end <= interval.start) return null;
  const initials = patientInitials(appointment.patientName);
  const link = new URL("/dashboard/appointments", origin);
  link.searchParams.set("appointmentId", appointment.id);
  const video = appointment.modality === "VIDEO";
  const accessUrl =
    video && videoEnabled()
      ? new URL(appointmentVideoPath(appointment.id), origin).href
      : link.href;
  return {
    summary: initials ? `Consulta – ${initials}` : "Consulta",
    location: video
      ? "Consulta por video"
      : [appointment.locationName, appointment.locationAddress]
          .filter(Boolean)
          .join(", "),
    description: accessUrl,
    start: { dateTime: new Date(interval.start).toISOString() },
    end: { dateTime: new Date(interval.end).toISOString() },
    status: appointment.status === "PENDING" ? "tentative" : "confirmed",
    visibility: "private",
    extendedProperties: { shared: { dopilot: "appointment" } },
    reminders: { useDefault: false },
  };
}

const eventId = () => randomBytes(20).toString("hex");

export async function pushAppointment(
  db: PrismaClient,
  google: Pick<GoogleClient, "putEvent" | "deleteEvent">,
  accessToken: string,
  connection: Pick<
    GoogleCalendarConnection,
    "doctorId" | "clinicId" | "googleSubject" | "destinationId"
  >,
  job: GoogleCalendarJob,
  origin: string,
) {
  const { doctorId, clinicId, googleSubject, destinationId } = connection;
  const { appointmentId, revision } = job;
  const scope = { doctorId, appointmentId };
  const linkScope = { ...scope, clinicId, googleSubject };
  const where = { doctorId_clinicId_googleSubject_appointmentId: linkScope };
  const [appointment, previous] = await Promise.all([
    db.appointment.findFirst({
      where: {
        id: appointmentId,
        doctorId,
        OR: [{ clinicId }, { clinicId: null }],
      },
      select: {
        id: true,
        date: true,
        time: true,
        duration: true,
        status: true,
        modality: true,
        locationName: true,
        locationAddress: true,
        location: { select: { name: true, address: true, timezone: true } },
        clinic: { select: { timezone: true } },
        doctor: { select: { clinic: { select: { timezone: true } } } },
        patient: { select: { user: { select: { name: true } } } },
      },
    }),
    db.googleCalendarEventLink.findUnique({ where }),
  ]);
  const event =
    appointment &&
    destinationId &&
    appointment.status !== "CANCELLED" &&
    (previous ||
      appointment.status === "PENDING" ||
      appointment.status === "CONFIRMED")
      ? appointmentEvent(
          {
            ...appointment,
            timezone: appointmentTimeZone(appointment),
            patientName: appointment.patient.user.name,
            locationName:
              appointment.locationName ?? appointment.location?.name ?? null,
            locationAddress:
              appointment.locationAddress ??
              appointment.location?.address ??
              null,
          },
          origin,
        )
      : null;

  if (previous && (!event || previous.calendarId !== destinationId)) {
    await google.deleteEvent(
      accessToken,
      previous.calendarId,
      previous.googleEventId,
    );
    await db.googleCalendarEventLink.delete({ where });
  }

  if (event && destinationId) {
    // Commit the ID before sending. If the response is lost, retries address
    // the same Google resource, including after an insert conflict.
    const link =
      previous?.calendarId === destinationId
        ? previous
        : await db.googleCalendarEventLink.create({
            data: {
              ...linkScope,
              calendarId: destinationId,
              googleEventId: eventId(),
            },
          });
    try {
      await google.putEvent(
        accessToken,
        destinationId,
        link.googleEventId,
        event,
      );
    } catch (error) {
      if (!(error instanceof GoogleEventGone)) throw error;
      // Google can keep a tombstone for a manually deleted ID.
      const replacement = await db.googleCalendarEventLink.update({
        where,
        data: { googleEventId: eventId() },
      });
      await google.putEvent(
        accessToken,
        destinationId,
        replacement.googleEventId,
        event,
      );
    }
  }
  // A concurrent appointment change can enqueue a newer revision while the
  // provider call runs. Leave that job ready for the next reconciliation.
  await db.googleCalendarJob.deleteMany({ where: { ...scope, revision } });
}
