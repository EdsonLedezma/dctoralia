import type { Prisma } from "@prisma/client";

import { appointmentTimeZone } from "~/server/domain/availability/clinic-time";
import { appointmentInstant } from "~/server/domain/messaging/appointment-reminders";

type AppointmentPolicyData = {
  date: Date;
  time: string;
  clinicId: string | null;
  clinic: { timezone: string } | null;
  location: { timezone: string | null } | null;
  doctor: {
    clinic: { timezone: string } | null;
    phone: string;
    bookingSettings: {
      clinicId: string;
      supportPhone: string | null;
      cancellationNoticeHours: number;
    } | null;
  };
};

export const cancellationPolicySelect = {
  date: true,
  time: true,
  clinicId: true,
  clinic: { select: { timezone: true } },
  location: { select: { timezone: true } },
  doctor: {
    select: {
      clinic: { select: { timezone: true } },
      phone: true,
      bookingSettings: {
        select: {
          clinicId: true,
          cancellationNoticeHours: true,
          supportPhone: true,
        },
      },
    },
  },
} satisfies Prisma.AppointmentSelect;

export function cancellationPolicy(appointment: AppointmentPolicyData) {
  const settings = appointment.doctor.bookingSettings;
  const applicable =
    appointment.clinicId === null || settings?.clinicId === appointment.clinicId
      ? settings
      : null;
  const hours = applicable?.cancellationNoticeHours ?? 0;
  const phone = applicable?.supportPhone || appointment.doctor.phone;
  const start = appointmentInstant(
    appointment.date,
    appointment.time,
    appointmentTimeZone(appointment),
  );
  return {
    hours,
    phone,
    start,
    deadline: hours ? new Date(start.getTime() - hours * 3_600_000) : null,
  };
}

export function cancellationPolicyMessage(
  policy: ReturnType<typeof cancellationPolicy>,
  now = new Date(),
) {
  if (!policy.deadline || now <= policy.deadline) return null;
  const window = policy.hours === 1 ? "1 hora" : `${policy.hours} horas`;
  const contact = policy.phone
    ? `Llama al consultorio al ${policy.phone}.`
    : "Contacta al consultorio.";
  return `Para cambiar la cita necesitas al menos ${window} de anticipación. ${contact}`;
}

export async function patientAppointmentChangeMessage(
  tx: Prisma.TransactionClient,
  appointmentId: string,
  now = new Date(),
) {
  const appointment = await tx.appointment.findUnique({
    where: { id: appointmentId },
    select: cancellationPolicySelect,
  });
  return appointment
    ? cancellationPolicyMessage(cancellationPolicy(appointment), now)
    : null;
}
