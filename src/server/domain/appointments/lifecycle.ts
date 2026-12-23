import type {
  AppointmentLifecycleEventType,
  AppointmentStatus,
  Prisma,
} from "@prisma/client";

type LifecycleEventInput = {
  clinicId: string | null;
  appointmentId: string;
  patientId: string;
  doctorId: string;
  actorUserId: string | null;
  eventType: AppointmentLifecycleEventType;
  fromStatus?: AppointmentStatus | null;
  toStatus: AppointmentStatus;
  scheduledAt: Date;
  scheduledTime: string;
  metadata?: Prisma.InputJsonValue;
  idempotencyKey?: string;
};

export async function recordAppointmentLifecycleEvent(
  tx: Prisma.TransactionClient,
  input: LifecycleEventInput,
) {
  if (input.eventType === "STATUS_CHANGED" && input.toStatus === "CANCELLED") {
    const doctor = await tx.doctor.findUnique({
      where: { id: input.doctorId },
      select: {
        clinicId: true,
        bookingSettings: {
          select: { clinicId: true, cancellationNoticeHours: true },
        },
      },
    });
    const settings = doctor?.bookingSettings;
    const cancellationNoticeHours =
      settings && settings.clinicId === (input.clinicId ?? doctor?.clinicId)
        ? settings.cancellationNoticeHours
        : 0;
    const metadata =
      input.metadata &&
      typeof input.metadata === "object" &&
      !Array.isArray(input.metadata)
        ? input.metadata
        : {};
    return tx.appointmentLifecycleEvent.create({
      data: { ...input, metadata: { ...metadata, cancellationNoticeHours } },
    });
  }
  return tx.appointmentLifecycleEvent.create({ data: input });
}
