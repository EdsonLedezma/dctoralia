import type {
  AppointmentStatus,
  Prisma,
  ServiceModality,
} from "@prisma/client";
import { modalityAvailable } from "../telemedicine/modality";
import { assignedConsultorio } from "../booking/assigned-consultorio";
import { calculateAvailability } from "./availability";
import { localDate, resolveTimeZone, shiftDay } from "./clinic-time";
import { getExternalBusyBlocks } from "../google-calendar/external-busy";

export const bookingStatuses = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
] satisfies AppointmentStatus[];

export const availabilityLocationSelect = {
  id: true,
  clinicId: true,
  isActive: true,
  name: true,
  address: true,
  directions: true,
  latitude: true,
  longitude: true,
} satisfies Prisma.ClinicLocationSelect;

export function bookableBlocks<
  T extends { locationId: string | null; clinicId: string | null },
  L extends Prisma.ClinicLocationGetPayload<{
    select: typeof availabilityLocationSelect;
  }>,
>(
  blocks: readonly T[],
  locations: readonly L[],
  clinicId: string,
  modality: ServiceModality = "PRESENCIAL",
) {
  if (!modalityAvailable(modality)) return [];
  return blocks.flatMap<T & { location: L | null }>((block) => {
    if (block.clinicId !== null && block.clinicId !== clinicId) return [];
    if (modality === "VIDEO") return [{ ...block, location: null }];
    const location = assignedConsultorio(locations, clinicId, block.locationId);
    return location ? [{ ...block, location }] : [];
  });
}

export async function getDoctorAvailability(
  db: Prisma.TransactionClient,
  {
    doctorId,
    clinicId,
    startDate,
    endDate = startDate,
    duration,
    modality,
    excludeAppointmentId,
    candidateTime,
    now = new Date(),
    latest,
  }: {
    doctorId: string;
    clinicId?: string | null;
    startDate: string;
    endDate?: string;
    duration: number;
    modality?: ServiceModality;
    excludeAppointmentId?: string;
    candidateTime?: string;
    now?: Date;
    latest?: Date;
  },
) {
  if (!modalityAvailable(modality)) return [];
  const first = localDate(startDate);
  const last = localDate(endDate);
  if (!first || !last || last < first) return [];
  const doctor = await db.doctor.findFirst({
    where: { id: doctorId, ...(clinicId ? { clinicId } : {}) },
    select: {
      clinic: {
        select: {
          id: true,
          timezone: true,
          locations: {
            where: { isActive: true },
            select: availabilityLocationSelect,
          },
        },
      },
      bookingSettings: { select: { clinicId: true, bufferMinutes: true } },
    },
  });
  if (!doctor?.clinic) return [];
  const clinic = doctor.clinic;
  const compatibleClinic = [{ clinicId: clinic.id }, { clinicId: null }];
  // Appointment.date is a local calendar label. Include adjacent labels for
  // buffers and older appointments whose duration crosses midnight.
  const [blocks, exceptions, appointments, externalBusy] = await Promise.all([
    db.schedule.findMany({
      where: { doctorId, isActive: true, OR: compatibleClinic },
      select: {
        clinicId: true,
        locationId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
      },
    }),
    db.scheduleException.findMany({
      where: {
        doctorId,
        clinicId: clinic.id,
        endsAt: { gt: shiftDay(first, -1) },
        startsAt: { lt: shiftDay(last, 2) },
      },
      select: { startsAt: true, endsAt: true },
    }),
    db.appointment.findMany({
      where: {
        doctorId,
        id: excludeAppointmentId ? { not: excludeAppointmentId } : undefined,
        OR: compatibleClinic,
        date: { gte: shiftDay(first, -1), lt: shiftDay(last, 2) },
        status: { in: bookingStatuses },
        AND: [
          {
            OR: [{ paymentHoldUntil: null }, { paymentHoldUntil: { gt: now } }],
          },
        ],
      },
      select: { date: true, time: true, duration: true },
    }),
    getExternalBusyBlocks(
      db,
      [{ doctorId, clinicId: clinic.id }],
      shiftDay(first, -1),
      shiftDay(last, 2),
    ),
  ]);

  return calculateAvailability({
    blocks: bookableBlocks(blocks, clinic.locations, clinic.id, modality),
    exceptions: [...exceptions, ...externalBusy],
    appointments,
    now,
    latest,
    duration,
    startDate,
    endDate,
    candidateTime,
    bufferMinutes:
      doctor.bookingSettings?.clinicId === clinic.id
        ? doctor.bookingSettings.bufferMinutes
        : 0,
    timezone: resolveTimeZone(clinic.timezone),
  });
}
