import type { Prisma } from "@prisma/client";
import { appointmentInterval } from "../availability/availability";
import { resolveTimeZone } from "../availability/clinic-time";
import { bookingStatuses } from "../availability/doctor-availability";

type ReleasedAppointment = Pick<
  Prisma.AppointmentGetPayload<object>,
  "clinicId" | "doctorId" | "date" | "time" | "duration" | "status"
>;

export async function enqueueWaitlistRelease(
  tx: Prisma.TransactionClient,
  release: {
    id: string;
    clinicId: string;
    doctorId: string;
    startsAt: Date;
    endsAt: Date;
  },
  now = new Date(),
) {
  if (release.endsAt <= now) return;
  await tx.waitlistRelease.upsert({
    where: { id: release.id },
    create: { ...release, readyAt: now },
    update: {},
  });
}

export async function releaseAppointment(
  tx: Prisma.TransactionClient,
  eventId: string,
  appointment: ReleasedAppointment,
) {
  if (!bookingStatuses.some((status) => status === appointment.status)) return;
  const doctor = await tx.doctor.findUnique({
    where: { id: appointment.doctorId },
    select: { clinic: { select: { id: true, timezone: true } } },
  });
  const clinic = doctor?.clinic;
  if (!clinic || (appointment.clinicId && appointment.clinicId !== clinic.id))
    return;
  const interval = appointmentInterval(
    appointment,
    resolveTimeZone(clinic.timezone),
  );
  if (interval) {
    await enqueueWaitlistRelease(tx, {
      id: "appointment:" + eventId,
      clinicId: clinic.id,
      doctorId: appointment.doctorId,
      startsAt: new Date(interval.start),
      endsAt: new Date(interval.end),
    });
  }
}
