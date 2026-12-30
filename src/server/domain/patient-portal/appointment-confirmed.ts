import { videoMessageReference } from "../telemedicine/messaging";
import { videoEnabled } from "../telemedicine/modality";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { clinicPrivacyHref } from "~/lib/legal/clinic-privacy";
import { claimLegalQuota } from "~/server/domain/clinic-legal/rate-limit";
import { enqueueMessage } from "~/server/domain/messaging/outbox";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";

/** "We got your request" messages that one phone may receive in a day. */
const MAX_RECEIVED_PER_DAY = 5;

type MessageAppointment = {
  id: string;
  clinicId: string | null;
  doctorId: string;
  patientId: string;
  date: Date;
  time: string;
  modality?: "PRESENCIAL" | "VIDEO";
  locationName?: string | null;
  locationAddress?: string | null;
  locationDirections?: string | null;
  locationLatitude?: number | null;
  locationLongitude?: number | null;
};

/** Sent when the doctor confirms the appointment. */
export function queueAppointmentConfirmation(
  tx: Prisma.TransactionClient,
  appointment: MessageAppointment,
) {
  return queueAppointmentMessage(tx, appointment, "CONFIRMED");
}

/** Sent when the request is saved, before the doctor confirms it. */
export function queueBookingReceived(
  tx: Prisma.TransactionClient,
  appointment: MessageAppointment,
) {
  return queueAppointmentMessage(tx, appointment, "RECEIVED");
}

async function queueAppointmentMessage(
  tx: Prisma.TransactionClient,
  appointment: MessageAppointment,
  kind: "CONFIRMED" | "RECEIVED",
) {
  if (!appointment.clinicId) return { queued: false };
  const { env } = await import("~/env");
  const video = appointment.modality === "VIDEO";
  const received = kind === "RECEIVED";
  // The access link only travels with the confirmation.
  const videoLink = video && !received;
  if (videoLink && (!videoEnabled() || !env.APP_URL || !env.AUTH_SECRET))
    return { queued: false };
  const [settings, patient, doctor, clinic, consent] = await Promise.all([
    tx.doctorBookingSettings.findUnique({
      where: { doctorId: appointment.doctorId },
    }),
    tx.patient.findUnique({
      where: { id: appointment.patientId },
      select: { phone: true, user: { select: { name: true } } },
    }),
    tx.doctor.findUnique({
      where: { id: appointment.doctorId },
      select: { clinicId: true, phone: true, user: { select: { name: true } } },
    }),
    tx.clinic.findUnique({
      where: { id: appointment.clinicId },
      select: {
        timezone: true,
        name: true,
        slug: true,
        privacyNotices: { take: 1, select: { version: true } },
      },
    }),
    tx.patientMessageConsent.findFirst({
      where: {
        clinicId: appointment.clinicId,
        patientId: appointment.patientId,
        channel: "WHATSAPP",
        purpose: "APPOINTMENT_CONFIRMATION",
        consentedAt: { not: null },
        revokedAt: null,
      },
      select: { id: true },
    }),
  ]);
  const phone = patient ? normalizeVoicePhone(patient.phone) : null;
  const supportPhone = normalizeVoicePhone(
    settings?.supportPhone ?? doctor?.phone ?? "",
  );
  const template = received
    ? env.SENT_BOOKING_RECEIVED_TEMPLATE
    : video
      ? env.SENT_VIDEO_CONFIRMATION_TEMPLATE
      : (settings?.confirmationTemplate ??
        env.SENT_APPOINTMENT_CONFIRMATION_TEMPLATE);
  if (
    !phone ||
    !supportPhone ||
    !consent ||
    !template ||
    !clinic ||
    doctor?.clinicId !== appointment.clinicId ||
    settings?.sendConfirmation === false ||
    env.DEMO_MODE === "true" ||
    env.SENT_ENABLED !== "true"
  )
    return { queued: false };
  // Anyone can type a stranger's number in a public booking.
  if (
    received &&
    !(await claimLegalQuota(
      tx,
      `booking-received:${createHash("sha256").update(phone).digest("hex")}`,
      MAX_RECEIVED_PER_DAY,
      24 * 60 * 60_000,
    ))
  )
    return { queued: false };
  const result = await enqueueMessage(tx, {
    clinicId: appointment.clinicId,
    channel: "WHATSAPP",
    recipient: phone,
    template,
    payload: {
      patient_name: patient?.user.name ?? "Paciente",
      doctor_name: doctor.user.name,
      clinic_name: clinic.name,
      appointment_date: new Intl.DateTimeFormat("es-MX", {
        dateStyle: "long",
        timeZone: "UTC",
      }).format(appointment.date),
      appointment_time: appointment.time,
      contact_phone: supportPhone,
      ...(videoLink
        ? videoMessageReference({
            ...appointment,
            clinicId: appointment.clinicId,
          })
        : {
            location_name: video
              ? "Consulta por video"
              : (appointment.locationName ?? clinic.name),
            location_address: appointment.locationAddress ?? "",
            location_directions: appointment.locationDirections ?? "",
            location_maps_url: appointment.locationAddress
              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(appointment.locationLatitude != null && appointment.locationLongitude != null ? `${appointment.locationLatitude},${appointment.locationLongitude}` : appointment.locationAddress)}`
              : "",
          }),
      // Approved templates may link the responsible clinic's privacy notice.
      privacy_notice_url:
        env.APP_URL && clinic.privacyNotices.length
          ? new URL(clinicPrivacyHref(clinic.slug), env.APP_URL).toString()
          : "",
    },
    idempotencyKey: received
      ? `booking-received:${appointment.id}`
      : `appointment-confirmed:${appointment.id}:${appointment.date.toISOString().slice(0, 10)}:${appointment.time}`,
    correlationId: appointment.id,
    sandbox: env.SENT_SANDBOX !== "false",
  });
  return { queued: true, messageId: result.id, sandbox: result.sandbox };
}
