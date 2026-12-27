import type { PrismaClient } from "@prisma/client";
import { env } from "~/env";
import {
  type AuthenticatedActor,
  appointmentScopeForActor,
} from "../authorization/access-policy";
import { resolveTimeZone } from "../availability/clinic-time";
import {
  teleconsultationConsent,
  verifyPatientVideoLink,
  videoRoomName,
  videoWindow,
  videoWindowState,
} from "./access";

export async function resolveVideoAccess(
  db: PrismaClient,
  input: { appointmentId: string; signature?: string },
  actor: AuthenticatedActor | undefined,
) {
  if (actor?.role === "ADMIN" || (!actor && !input.signature)) return null;

  const appointment = await db.appointment.findFirst({
    where: {
      id: input.appointmentId,
      modality: "VIDEO",
      clinicId: { not: null },
      ...(actor?.role === "PATIENT" ? appointmentScopeForActor(actor) : {}),
      ...(actor?.role === "DOCTOR"
        ? {
            ...appointmentScopeForActor(actor),
            clinic: {
              members: {
                some: { userId: actor.id, role: { not: "RECEPTIONIST" } },
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      clinicId: true,
      patientId: true,
      doctorId: true,
      date: true,
      time: true,
      duration: true,
      status: true,
      videoOpenedRoom: true,
      clinic: { select: { timezone: true } },
      videoConsents: {
        where: { version: teleconsultationConsent.version },
        select: { version: true },
      },
    },
  });
  if (!appointment?.clinicId || !appointment.clinic) return null;
  const window = videoWindow(
    appointment,
    resolveTimeZone(appointment.clinic.timezone),
  );
  if (!window) return null;

  const role = actor?.role === "DOCTOR" ? "doctor" : "patient";
  if (
    !actor &&
    (!input.signature ||
      !env.AUTH_SECRET ||
      !verifyPatientVideoLink(
        appointment,
        window,
        env.AUTH_SECRET,
        input.signature,
      ))
  )
    return null;

  const name = videoRoomName(appointment, window);
  const timeState = videoWindowState(window);
  // A bearer link only grants access during the appointment window.
  if (!actor && (timeState !== "open" || appointment.status !== "CONFIRMED"))
    return null;
  const state =
    appointment.status === "PENDING"
      ? "unconfirmed"
      : appointment.status !== "CONFIRMED"
        ? "closed"
        : timeState === "open" &&
            role === "patient" &&
            appointment.videoOpenedRoom !== name
          ? "waiting"
          : timeState;

  return {
    appointment: { ...appointment, clinicId: appointment.clinicId },
    room: { name, ...window },
    state,
    role,
    consented: appointment.videoConsents.length > 0,
  } as const;
}
