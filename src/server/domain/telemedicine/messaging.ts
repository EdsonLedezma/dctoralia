import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { env } from "~/env";
import {
  signedPatientVideoLink,
  videoWindow,
  videoWindowState,
} from "./access";
import { videoEnabled } from "./modality";
import { resolveTimeZone } from "../availability/clinic-time";
import { MessagingProviderError } from "../messaging/messaging-provider";

const videoMessageSchema = z.object({
  appointmentId: z.string().cuid(),
  clinicId: z.string().min(1),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string(),
});

export function videoMessageReference(appointment: {
  id: string;
  clinicId: string;
  date: Date;
  time: string;
}): Prisma.InputJsonObject {
  return {
    videoAppointment: {
      appointmentId: appointment.id,
      clinicId: appointment.clinicId,
      day: appointment.date.toISOString().slice(0, 10),
      time: appointment.time,
    },
  };
}

export async function prepareVideoMessage(
  db: Pick<PrismaClient, "appointment">,
  payload: Prisma.JsonValue,
) {
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    !("videoAppointment" in payload)
  )
    return payload;

  const { videoAppointment, ...parameters } = payload;
  const parsed = videoMessageSchema.safeParse(videoAppointment);
  const { AUTH_SECRET, APP_URL } = env;
  if (!parsed.success || !videoEnabled() || !AUTH_SECRET || !APP_URL) {
    throw new MessagingProviderError(
      "VIDEO_LINK_UNAVAILABLE",
      "No se pudo preparar el acceso de teleconsulta.",
      false,
    );
  }

  const { appointmentId, clinicId, day, time } = parsed.data;
  const appointment = await db.appointment.findFirst({
    where: {
      id: appointmentId,
      clinicId,
      date: new Date(day + "T00:00:00Z"),
      time,
      modality: "VIDEO",
      status: "CONFIRMED",
    },
    select: {
      id: true,
      clinicId: true,
      patientId: true,
      date: true,
      time: true,
      duration: true,
      clinic: { select: { timezone: true } },
    },
  });
  const zone = resolveTimeZone(appointment?.clinic?.timezone);
  const window = appointment && videoWindow(appointment, zone);
  const link =
    appointment && window && videoWindowState(window) !== "closed"
      ? signedPatientVideoLink(appointment, zone, AUTH_SECRET, APP_URL)
      : null;
  if (!link)
    throw new MessagingProviderError(
      "VIDEO_APPOINTMENT_CHANGED",
      "La cita cambió antes del envío.",
      false,
    );
  return { ...parameters, video_url: link };
}
