import type { Prisma } from "@prisma/client";
import {
  availabilityLocationSelect,
  bookableBlocks,
} from "../availability/doctor-availability";
import { shiftDay } from "../availability/clinic-time";
import {
  appointmentMetrics,
  ratio,
  type reportBounds,
  scheduleMinutes,
} from "./metrics";

type ReportScope = {
  clinicId: string;
  doctorIds: string[];
  locationId?: string;
};

export async function clinicReport(
  db: Prisma.TransactionClient,
  scope: ReportScope,
  bounds: NonNullable<ReturnType<typeof reportBounds>>,
  timezone: string,
  now = new Date(),
) {
  const { clinicId, doctorIds, locationId } = scope;
  const doctorId = { in: doctorIds };
  const appointmentScope = {
    doctorId,
    locationId,
    OR: [{ clinicId }, { clinicId: null, doctor: { clinicId } }],
  } satisfies Prisma.AppointmentWhereInput;
  const appointmentDate = { gte: bounds.firstDay, lt: bounds.nextDay };
  const intervalDate = {
    gte: shiftDay(bounds.firstDay, -1),
    lt: bounds.nextDay,
  };
  const instantRange = { gte: bounds.from, lt: bounds.until };
  const offerScope = {
    entry: { clinicId, doctorId },
    locationId,
    createdAt: instantRange,
  };

  const [
    appointments,
    cancellations,
    doctors,
    locations,
    payments,
    offerGroups,
    registrations,
  ] = await Promise.all([
    db.appointment.findMany({
      where: { ...appointmentScope, date: intervalDate },
      select: {
        id: true,
        date: true,
        time: true,
        createdAt: true,
        doctorId: true,
        duration: true,
        patientId: true,
        status: true,
      },
    }),
    db.appointmentLifecycleEvent.findMany({
      where: {
        eventType: "STATUS_CHANGED",
        toStatus: "CANCELLED",
        appointment: {
          ...appointmentScope,
          date: appointmentDate,
          status: "CANCELLED",
        },
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      distinct: ["appointmentId"],
      select: {
        appointmentId: true,
        occurredAt: true,
        scheduledAt: true,
        scheduledTime: true,
        metadata: true,
      },
    }),
    db.doctor.findMany({
      where: { id: doctorId, clinicId },
      select: {
        id: true,
        bookingSettings: {
          select: { cancellationNoticeHours: true, clinicId: true },
        },
        schedules: {
          where: { isActive: true, OR: [{ clinicId }, { clinicId: null }] },
          select: {
            clinicId: true,
            locationId: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
          },
        },
        scheduleExceptions: {
          where: {
            clinicId,
            startsAt: { lt: bounds.until },
            endsAt: { gt: bounds.from },
          },
          select: { startsAt: true, endsAt: true },
        },
      },
    }),
    db.clinicLocation.findMany({
      where: { clinicId, isActive: true },
      select: availabilityLocationSelect,
    }),
    db.appointmentPayment.groupBy({
      by: ["method"],
      where: {
        clinicId,
        paidAt: instantRange,
        voidedAt: null,
        appointment: { doctorId, locationId },
      },
      _sum: { amountCents: true },
    }),
    db.waitlistOffer.groupBy({
      by: ["status"],
      where: offerScope,
      _count: { _all: true },
    }),
    locationId
      ? []
      : db.waitlistEntry.groupBy({
          by: ["status"],
          where: { clinicId, doctorId, createdAt: instantRange },
          _count: { _all: true },
        }),
  ]);

  const patientIds = [
    ...new Set(
      appointments
        .filter(
          (item) => item.status === "COMPLETED" && item.date >= bounds.firstDay,
        )
        .map((item) => item.patientId),
    ),
  ];
  const previousPatients = new Set<string>();
  for (let i = 0; i < patientIds.length; i += 1000) {
    const previous = await db.appointment.groupBy({
      by: ["patientId"],
      where: {
        patientId: { in: patientIds.slice(i, i + 1000) },
        doctorId,
        OR: [{ clinicId }, { clinicId: null, doctor: { clinicId } }],
        status: "COMPLETED",
        date: { lt: bounds.firstDay },
      },
    });
    for (const { patientId } of previous) previousPatients.add(patientId);
  }

  const metrics = appointmentMetrics({
    appointments,
    previousPatients,
    bounds,
    timezone,
    now,
    thresholds: new Map(
      doctors.map((doctor) => [
        doctor.id,
        doctor.bookingSettings?.clinicId === clinicId
          ? doctor.bookingSettings.cancellationNoticeHours
          : 0,
      ]),
    ),
    cancellations: new Map(
      cancellations.flatMap((event) =>
        event.appointmentId ? [[event.appointmentId, event]] : [],
      ),
    ),
  });
  const availableMinutes = doctors.reduce((total, doctor) => {
    const blocks = bookableBlocks(doctor.schedules, locations, clinicId).filter(
      (block) => !locationId || block.location?.id === locationId,
    );
    return (
      total +
      scheduleMinutes(blocks, doctor.scheduleExceptions, bounds, timezone)
    );
  }, 0);
  const offers = offerGroups.reduce(
    (total, group) => total + group._count._all,
    0,
  );
  const offersBooked =
    offerGroups.find((group) => group.status === "BOOKED")?._count._all ?? 0;
  const joined = registrations.reduce(
    (total, group) => total + group._count._all,
    0,
  );
  const entriesBooked =
    registrations.find((group) => group.status === "BOOKED")?._count._all ?? 0;
  return {
    ...metrics,
    availableMinutes,
    occupancyRate: ratio(metrics.reservedMinutes, availableMinutes),
    payments: {
      EFECTIVO:
        payments.find((group) => group.method === "EFECTIVO")?._sum
          .amountCents ?? 0,
      TARJETA:
        payments.find((group) => group.method === "TARJETA")?._sum
          .amountCents ?? 0,
      TRANSFERENCIA:
        payments.find((group) => group.method === "TRANSFERENCIA")?._sum
          .amountCents ?? 0,
      OTRO:
        payments.find((group) => group.method === "OTRO")?._sum.amountCents ??
        0,
    },
    offers,
    offersBooked,
    offerConversion: ratio(offersBooked, offers),
    registrationConversion: locationId ? null : ratio(entriesBooked, joined),
    joined,
    entriesBooked,
  };
}

export type ClinicReport = Awaited<ReturnType<typeof clinicReport>>;
