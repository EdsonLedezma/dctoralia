import { offeredModalities } from "~/server/domain/telemedicine/modality";
import {
  paymentHold,
  startDepositCheckout,
} from "~/server/integrations/stripe/connect-checkout";
import { bookingLocationSnapshot } from "./assigned-consultorio";
import { Prisma, type PrismaClient } from "@prisma/client";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";
import {
  bookingDeadline,
  clinicInstant,
  resolveTimeZone,
} from "../availability/clinic-time";
import { getDoctorAvailability } from "../availability/doctor-availability";
import type { GuestBookingInput } from "./guest-booking.schema";
export class GuestBookingError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export function bookingInstant(date: string, time: string, zone: string) {
  const instant = clinicInstant(date, time, zone);
  if (!instant)
    throw new GuestBookingError("Horario no válido para el consultorio.");
  return instant;
}
export async function createGuestBooking(
  db: PrismaClient,
  input: GuestBookingInput,
  context: {
    actorUserId?: string;
    clinicId?: string;
    existingPatientId?: string;
    publicRequest: boolean;
  },
): Promise<{
  id: string;
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
  checkoutUrl?: string;
}> {
  const reservation = await db.$transaction(
    async (tx) => {
      const doctor = await tx.doctor.findFirst({
        where: {
          id: input.doctorId,
          ...(context.clinicId ? { clinicId: context.clinicId } : {}),
          ...(context.publicRequest
            ? { licenseVerificationStatus: "VERIFIED" }
            : {}),
        },
        select: {
          id: true,
          clinicId: true,
          userId: true,
          clinic: { select: { timezone: true } },
        },
      });
      if (!doctor?.clinicId)
        throw new GuestBookingError("El consultorio no está disponible.", 404);
      if (context.publicRequest) {
        const settings = await tx.doctorBookingSettings.findUnique({
          where: { doctorId: doctor.id },
          select: { publicBookingEnabled: true },
        });
        if (settings && !settings.publicBookingEnabled)
          throw new GuestBookingError(
            "Este médico no recibe solicitudes públicas.",
            403,
          );
      }
      const instant = bookingInstant(
        input.date,
        input.time,
        resolveTimeZone(doctor.clinic?.timezone),
      );
      const now = new Date();
      if (instant <= now || instant > bookingDeadline(now))
        throw new GuestBookingError(
          "Selecciona un horario futuro dentro de los próximos 90 días.",
        );
      const service = await tx.service.findFirst({
        where: {
          id: input.serviceId,
          doctorId: doctor.id,
          clinicId: doctor.clinicId,
          isActive: true,
          ...offeredModalities(),
        },
        select: { duration: true, modality: true },
      });
      if (!service || service.duration <= 0)
        throw new GuestBookingError("Servicio no disponible.", 404);
      const day = new Date(input.date + "T00:00:00Z");
      const [slot] = await getDoctorAvailability(tx, {
        doctorId: doctor.id,
        clinicId: doctor.clinicId,
        startDate: input.date,
        duration: service.duration,
        modality: service.modality,
        candidateTime: input.time,
        now,
      });
      if (!slot?.available)
        throw new GuestBookingError(
          "Ese horario no está disponible. Elige otro.",
          409,
        );
      let patient = context.existingPatientId
        ? await tx.patient.findFirst({
            where: {
              id: context.existingPatientId,
              ...(context.publicRequest
                ? { userId: context.actorUserId }
                : {
                    appointments: {
                      some: { clinicId: doctor.clinicId, doctorId: doctor.id },
                    },
                  }),
            },
            select: { id: true, userId: true, phone: true },
          })
        : null;
      if (context.existingPatientId && !patient)
        throw new GuestBookingError(
          "No se pudo confirmar el paciente de este consultorio.",
          403,
        );
      if (
        patient &&
        context.publicRequest &&
        normalizeVoicePhone(patient.phone) !== input.phone
      ) {
        throw new GuestBookingError(
          "Usa el teléfono de tu ficha o actualízalo desde tu perfil antes de reservar.",
          409,
        );
      }
      if (!patient) {
        const user = await tx.user.create({
          data: {
            name: input.name,
            phone: input.phone,
            email: null,
            password: null,
            role: "PATIENT",
            isGuest: true,
          },
          select: { id: true },
        });
        patient = await tx.patient.create({
          data: {
            userId: user.id,
            phone: input.phone,
            clinicId: doctor.clinicId,
          },
          select: { id: true, userId: true, phone: true },
        });
      }
      await tx.clinicPatient.upsert({
        where: {
          clinicId_patientId: {
            clinicId: doctor.clinicId,
            patientId: patient.id,
          },
        },
        create: {
          clinicId: doctor.clinicId,
          patientId: patient.id,
          source: "MANUAL",
          addedByUserId: context.actorUserId,
        },
        update: {},
      });
      if (input.contactConsent) {
        for (const purpose of [
          "APPOINTMENT_REMINDER",
          "APPOINTMENT_CONFIRMATION",
          "PORTAL_INVITATION",
        ] as const) {
          await tx.patientMessageConsent.upsert({
            where: {
              patientId_clinicId_channel_purpose: {
                patientId: patient.id,
                clinicId: doctor.clinicId,
                channel: "WHATSAPP",
                purpose,
              },
            },
            create: {
              patientId: patient.id,
              clinicId: doctor.clinicId,
              channel: "WHATSAPP",
              purpose,
              consentedAt: new Date(),
            },
            update: { consentedAt: new Date(), revokedAt: null },
          });
        }
      }
      const hold = context.publicRequest
        ? await paymentHold(
            tx,
            {
              id: input.serviceId,
              doctorId: doctor.id,
              clinicId: doctor.clinicId,
            },
            input.payDeposit ?? false,
          )
        : undefined;
      const appointment = await tx.appointment.create({
        data: {
          doctorId: doctor.id,
          clinicId: doctor.clinicId,
          patientId: patient.id,
          serviceId: input.serviceId,
          ...bookingLocationSnapshot(slot.block.location),
          date: day,
          time: input.time,
          duration: service.duration,
          modality: service.modality,
          status: "PENDING",
          ...hold,
          reason:
            input.intake?.symptoms.slice(0, 500) ??
            "Cita registrada por recepción",
          intakeSymptoms: input.intake?.symptoms,
          intakeAllergies: input.intake?.allergies,
          intakeMedications: input.intake?.medications,
          intakeContext: input.intake?.context,
        },
        select: { id: true, status: true },
      });
      await tx.appointmentLifecycleEvent.create({
        data: {
          clinicId: doctor.clinicId,
          doctorId: doctor.id,
          patientId: patient.id,
          appointmentId: appointment.id,
          actorUserId: context.actorUserId,
          eventType: "CREATED",
          toStatus: "PENDING",
          scheduledAt: day,
          scheduledTime: input.time,
          metadata: {
            source: context.publicRequest ? "PUBLIC_BOOKING" : "RECEPTION",
          },
        },
      });
      if (!hold)
        await tx.notification.create({
          data: {
            recipientUserId: doctor.userId,
            clinicId: doctor.clinicId,
            doctorId: doctor.id,
            patientId: patient.id,
            appointmentId: appointment.id,
            type: "APPOINTMENT_BOOKED",
            title: "Nueva solicitud de cita",
            message: `Solicitud para el ${input.date} a las ${input.time}.`,
          },
        });
      return {
        appointment,
        hold,
        clinicId: doctor.clinicId,
        doctorId: doctor.id,
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 10000,
    },
  );
  const { appointment, hold, clinicId, doctorId } = reservation;
  let checkoutUrl: string | null = null;
  if (hold) {
    try {
      checkoutUrl = await startDepositCheckout(db, {
        ...hold,
        id: appointment.id,
        clinicId,
        doctorId,
      });
    } catch {
      throw new GuestBookingError(
        "No se pudo abrir el pago del anticipo. Intenta reservar de nuevo.",
        503,
      );
    }
  }
  return checkoutUrl ? { ...appointment, checkoutUrl } : appointment;
}
