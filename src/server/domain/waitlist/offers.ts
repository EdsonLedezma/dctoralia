import { createHash, randomBytes } from "node:crypto";
import { Prisma, type PrismaClient, type WaitlistOffer } from "@prisma/client";
import { env } from "~/env";
import { patientScopeForActor } from "../authorization/access-policy";
import {
  bookingDeadline,
  calendarDay,
  clinicInstant,
  clinicToday,
  resolveTimeZone,
} from "../availability/clinic-time";
import { getDoctorAvailability } from "../availability/doctor-availability";
import { appointmentInterval, intersects } from "../availability/availability";
import { bookingLocationSnapshot } from "../booking/assigned-consultorio";
import { recordAppointmentLifecycleEvent } from "../appointments/lifecycle";
import {
  recipientPhone,
  scheduleAppointmentReminders,
} from "../messaging/appointment-reminders";
import { bookableDoctorScope } from "../patients/relationship";
import { enqueueMessage } from "../messaging/outbox";
import { matchesPreferences } from "./preferences";

const offerLifetime = 30 * 60_000;
export const waitlistMessagePrefix = "waitlist-offer:";
const serializable = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};

function isWriteConflict(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError)
    return error.code === "P2034";
  // The pg adapter can also surface a serialization failure during COMMIT.
  if (!(error instanceof Error) || error.name !== "DriverAdapterError")
    return false;
  const cause = error.cause;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "kind" in cause &&
    cause.kind === "TransactionWriteConflict"
  );
}

export async function waitlistTransaction<T>(
  db: PrismaClient,
  run: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(run, serializable);
    } catch (error) {
      if (attempt >= 2 || !isWriteConflict(error)) throw error;
    }
  }
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export const waitlistServiceScope = (doctorId: string, clinicId: string) => ({
  doctorId,
  isActive: true,
  OR: [{ clinicId }, { clinicId: null }],
});

export async function cancelOfferMessage(
  tx: Prisma.TransactionClient,
  offerId: string,
) {
  await tx.messageOutbox.updateMany({
    where: {
      idempotencyKey: waitlistMessagePrefix + offerId,
      status: { in: ["PENDING", "FAILED"] },
    },
    data: { status: "CANCELLED", lastErrorCode: "OFFER_CLOSED" },
  });
}

async function finishOffer(
  tx: Prisma.TransactionClient,
  offer: Pick<WaitlistOffer, "id" | "entryId">,
  status: "EXPIRED" | "UNAVAILABLE",
  now: Date,
) {
  await tx.waitlistOffer.update({ where: { id: offer.id }, data: { status } });
  await tx.waitlistEntry.updateMany({
    where: { id: offer.entryId, status: "OFFERED", validUntil: { gt: now } },
    data: { status: "ACTIVE" },
  });
  await tx.waitlistEntry.updateMany({
    where: { id: offer.entryId, status: "OFFERED", validUntil: { lte: now } },
    data: { status: "EXPIRED" },
  });
  await cancelOfferMessage(tx, offer.id);
}

export type ReleasedWindow = { startsAt: Date; endsAt: Date };
type CandidateSlot = { date: string; time: string; available: boolean };

export function matchingSlot<T extends CandidateSlot>(
  slots: T[],
  entry: { startDate: Date; endDate: Date; windows: unknown },
  release: ReleasedWindow,
  duration: number,
  timezone: string,
  permits?: (interval: { start: number; end: number }) => boolean,
) {
  return slots.find((slot) => {
    if (
      !slot.available ||
      slot.date < calendarDay(entry.startDate) ||
      slot.date > calendarDay(entry.endDate) ||
      !matchesPreferences(entry.windows, slot.time, duration)
    )
      return false;
    const start = clinicInstant(slot.date, slot.time, timezone)?.getTime();
    if (start === undefined) return false;
    const end = start + duration * 60_000;
    return (
      start >= release.startsAt.getTime() &&
      end <= release.endsAt.getTime() &&
      (!permits || permits({ start, end }))
    );
  });
}

const entryInclude = {
  patient: {
    select: {
      phone: true,
      userId: true,
      accountLink: { select: { userId: true, active: true } },
    },
  },
} satisfies Prisma.WaitlistEntryInclude;

/** The account that answers for a ficha: the linked one, or its own user. */
const entryOwnerId = ({
  accountLink,
  userId,
}: Prisma.WaitlistEntryGetPayload<{
  include: typeof entryInclude;
}>["patient"]) => (accountLink?.active ? accountLink.userId : userId);

const canBookDoctor = async (
  tx: Prisma.TransactionClient,
  doctorId: string,
  ownerId: string,
) =>
  Boolean(
    await tx.doctor.findFirst({
      where: { id: doctorId, ...bookableDoctorScope(ownerId) },
      select: { id: true },
    }),
  );

async function canMessage(
  tx: Prisma.TransactionClient,
  entry: {
    clinicId: string;
    patientId: string;
    channel: "APP" | "SMS" | "WHATSAPP";
  },
) {
  if (entry.channel === "APP") return false;
  return Boolean(
    await tx.patientMessageConsent.findFirst({
      where: {
        clinicId: entry.clinicId,
        patientId: entry.patientId,
        channel: entry.channel,
        purpose: "WAITLIST_OFFER",
        consentedAt: { not: null },
        revokedAt: null,
      },
      select: { id: true },
    }),
  );
}

export async function canDispatchWaitlistMessage(
  db: PrismaClient,
  message: {
    idempotencyKey: string;
    clinicId: string | null;
    channel: string;
    recipient: string;
  },
  now: Date,
) {
  if (!message.idempotencyKey.startsWith(waitlistMessagePrefix)) return true;
  const offer = await db.waitlistOffer.findUnique({
    where: { id: message.idempotencyKey.slice(waitlistMessagePrefix.length) },
    include: { entry: { include: entryInclude } },
  });
  return (
    !!offer &&
    offer.status === "PENDING" &&
    offer.expiresAt > now &&
    offer.entry.status === "OFFERED" &&
    offer.entry.clinicId === message.clinicId &&
    offer.entry.channel === message.channel &&
    recipientPhone(offer.entry.patient.phone) === message.recipient &&
    (await canMessage(db, offer.entry))
  );
}

async function notifyOffer(
  tx: Prisma.TransactionClient,
  entry: Prisma.WaitlistEntryGetPayload<{ include: typeof entryInclude }>,
  offer: WaitlistOffer,
  token: string,
) {
  const date = calendarDay(offer.date);
  await tx.notification.create({
    data: {
      clinicId: entry.clinicId,
      doctorId: entry.doctorId,
      patientId: entry.patientId,
      recipientUserId: entryOwnerId(entry.patient),
      type: "WAITLIST_OFFER",
      idempotencyKey: waitlistMessagePrefix + offer.id,
      title: "Se liberó un horario",
      message: `Puedes solicitar el horario del ${date} a las ${offer.time} desde tu lista de espera.`,
    },
  });
  const recipient = recipientPhone(entry.patient.phone);
  if (
    entry.channel === "APP" ||
    !recipient ||
    !env.APP_URL ||
    env.SENT_ENABLED !== "true" ||
    env.DEMO_MODE === "true" ||
    !env.SENT_WAITLIST_OFFER_TEMPLATE ||
    !(await canMessage(tx, entry))
  )
    return;
  const url = new URL("/lista-de-espera/oferta", env.APP_URL);
  url.hash = token;
  await enqueueMessage(tx, {
    clinicId: entry.clinicId,
    channel: entry.channel,
    recipient,
    template: env.SENT_WAITLIST_OFFER_TEMPLATE,
    payload: { date, time: offer.time, url: url.href },
    correlationId: offer.id,
    idempotencyKey: waitlistMessagePrefix + offer.id,
    expiresAt: offer.expiresAt,
    sandbox: env.SENT_SANDBOX !== "false",
  });
}

export async function advanceWaitlistRelease(
  db: PrismaClient,
  id: string,
  fixedNow?: Date,
) {
  return waitlistTransaction(db, async (tx) => {
    const now = fixedNow ?? new Date();
    const release = await tx.waitlistRelease.findUnique({
      where: { id },
      include: {
        clinic: { select: { timezone: true } },
        doctor: { select: { clinicId: true } },
        offers: { where: { status: "PENDING" }, take: 1 },
      },
    });
    if (!release?.readyAt || release.readyAt > now) return false;
    const pending = release.offers[0];
    if (pending) {
      if (pending.expiresAt > now) return false;
      await finishOffer(tx, pending, "EXPIRED", now);
    }
    await tx.waitlistRelease.update({ where: { id }, data: { readyAt: null } });
    if (release.endsAt <= now || release.doctor.clinicId !== release.clinicId)
      return false;

    const { clinicId, doctorId } = release;
    const timezone = resolveTimeZone(release.clinic.timezone);
    const startDate = clinicToday(
      release.startsAt > now ? release.startsAt : now,
      timezone,
    );
    const endDate = clinicToday(release.endsAt, timezone);
    const entries = await tx.waitlistEntry.findMany({
      where: {
        clinicId: release.clinicId,
        doctorId: release.doctorId,
        status: "ACTIVE",
        startDate: { lte: new Date(endDate) },
        endDate: { gte: new Date(startDate) },
        validUntil: { gt: now },
        offers: { none: { releaseId: id } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: entryInclude,
    });
    if (!entries.length) return false;

    const services = await tx.service.findMany({
      where: waitlistServiceScope(release.doctorId, release.clinicId),
      select: { id: true, duration: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const servicesById = new Map(
      services.map((service) => [service.id, service]),
    );
    const availability = new Map<
      number,
      Awaited<ReturnType<typeof getDoctorAvailability>>
    >();
    const outstanding = await tx.waitlistOffer.findMany({
      where: {
        status: "PENDING",
        expiresAt: { gt: now },
        entry: { clinicId: release.clinicId, doctorId: release.doctorId },
        date: { gte: new Date(startDate), lte: new Date(endDate) },
      },
      select: { date: true, time: true, duration: true, expiresAt: true },
    });
    const outstandingIntervals = outstanding.flatMap((offer) => {
      const interval = appointmentInterval(offer, timezone);
      return interval ? [{ ...interval, expiresAt: offer.expiresAt }] : [];
    });
    let retryAt: Date | undefined;
    const releaseDate = clinicToday(release.startsAt, timezone);
    const exactTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(release.startsAt);
    async function slotsFor(duration: number) {
      const cached = availability.get(duration);
      if (cached) return cached;
      const params = {
        doctorId,
        clinicId,
        duration,
        now,
        latest: bookingDeadline(now),
      };
      const lastDay = clinicToday(params.latest, timezone);
      const [regular, exact] = await Promise.all([
        getDoctorAvailability(tx, {
          ...params,
          startDate,
          endDate: endDate < lastDay ? endDate : lastDay,
        }),
        releaseDate === startDate
          ? getDoctorAvailability(tx, {
              ...params,
              startDate,
              candidateTime: exactTime,
            })
          : [],
      ]);
      const slots = [...exact, ...regular].sort(
        (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
      );
      availability.set(duration, slots);
      return slots;
    }
    for (const entry of entries) {
      const selected = entry.serviceId
        ? servicesById.get(entry.serviceId)
        : undefined;
      if (entry.serviceId && !selected) continue;
      if (!(await canBookDoctor(tx, doctorId, entryOwnerId(entry.patient))))
        continue;
      let match;
      for (const service of selected ? [selected] : services) {
        const slot = matchingSlot(
          await slotsFor(service.duration),
          entry,
          release,
          service.duration,
          timezone,
          (interval) => {
            const conflicts = outstandingIntervals.filter((offer) =>
              intersects(offer, interval),
            );
            for (const conflict of conflicts) {
              if (!retryAt || conflict.expiresAt < retryAt)
                retryAt = conflict.expiresAt;
            }
            return conflicts.length === 0;
          },
        );
        if (slot) {
          match = { service, slot };
          break;
        }
      }
      if (!match) continue;
      const { slot, service } = match;
      // Offers are in-person only for now; video slots have no consultorio.
      const location = slot.block.location;
      if (!location) continue;
      const start = clinicInstant(slot.date, slot.time, timezone)!;
      const expiresAt = new Date(
        Math.min(start.getTime(), now.getTime() + offerLifetime),
      );
      const token = randomBytes(32).toString("base64url");
      await tx.waitlistEntry.update({
        where: { id: entry.id },
        data: { status: "OFFERED" },
      });
      const offer = await tx.waitlistOffer.create({
        data: {
          releaseId: id,
          entryId: entry.id,
          serviceId: service.id,
          locationId: location.id,
          date: new Date(slot.date),
          time: slot.time,
          duration: service.duration,
          tokenHash: hashToken(token),
          expiresAt,
          createdAt: now,
        },
      });
      await tx.waitlistRelease.update({
        where: { id },
        data: { readyAt: expiresAt },
      });
      await notifyOffer(tx, entry, offer, token);
      return true;
    }
    if (retryAt)
      await tx.waitlistRelease.update({
        where: { id },
        data: { readyAt: retryAt },
      });
    return false;
  });
}

export async function processWaitlist(db: PrismaClient, now = new Date()) {
  const { count: expired } = await db.waitlistEntry.updateMany({
    where: { status: "ACTIVE", validUntil: { lte: now } },
    data: { status: "EXPIRED" },
  });
  const releases = await db.waitlistRelease.findMany({
    where: { readyAt: { lte: now } },
    orderBy: [{ readyAt: "asc" }, { id: "asc" }],
    select: { id: true },
    take: 25,
  });
  let offered = 0;
  let failed = 0;
  for (const { id } of releases) {
    try {
      if (await advanceWaitlistRelease(db, id)) offered++;
    } catch {
      failed++;
    }
  }
  return { processed: releases.length, offered, expired, failed };
}

export type OfferReference = { id: string } | { token: string };

export function offerScope(
  reference: OfferReference,
  userId: string,
): Prisma.WaitlistOfferWhereInput {
  return {
    ...("token" in reference
      ? { tokenHash: hashToken(reference.token) }
      : { id: reference.id }),
    entry: { patient: patientScopeForActor({ id: userId, role: "PATIENT" }) },
  };
}

export async function acceptWaitlistOffer(
  db: PrismaClient,
  reference: OfferReference,
  userId: string,
  fixedNow?: Date,
) {
  return waitlistTransaction(db, async (tx) => {
    const now = fixedNow ?? new Date();
    const offer = await tx.waitlistOffer.findFirst({
      where: offerScope(reference, userId),
      include: { entry: true },
    });
    if (!offer) return { status: "NOT_FOUND" } as const;
    if (offer.status === "BOOKED" && offer.appointmentId)
      return { status: "BOOKED", appointmentId: offer.appointmentId } as const;
    if (offer.status === "UNAVAILABLE")
      return { status: "UNAVAILABLE" } as const;
    if (
      offer.expiresAt <= now ||
      offer.status !== "PENDING" ||
      offer.entry.status !== "OFFERED"
    )
      return { status: "EXPIRED" } as const;

    const { clinicId, doctorId, patientId } = offer.entry;
    const [doctor, service] = await Promise.all([
      tx.doctor.findFirst({
        where: { id: doctorId, clinicId, ...bookableDoctorScope(userId) },
        select: { id: true },
      }),
      tx.service.findFirst({
        where: {
          ...waitlistServiceScope(doctorId, clinicId),
          id: offer.serviceId,
        },
      }),
    ]);
    const date = calendarDay(offer.date);
    const available =
      doctor && service && service.duration === offer.duration
        ? await getDoctorAvailability(tx, {
            doctorId,
            clinicId,
            startDate: date,
            candidateTime: offer.time,
            duration: offer.duration,
            now,
          })
        : [];
    const slot = available.find(
      (option) =>
        option.available && option.block.location?.id === offer.locationId,
    );
    if (!slot) {
      await finishOffer(tx, offer, "UNAVAILABLE", now);
      await tx.waitlistRelease.update({
        where: { id: offer.releaseId },
        data: { readyAt: now },
      });
      return { status: "UNAVAILABLE" } as const;
    }
    const appointment = await tx.appointment.create({
      data: {
        doctorId,
        clinicId,
        patientId,
        serviceId: offer.serviceId,
        ...bookingLocationSnapshot(slot.block.location),
        date: offer.date,
        time: offer.time,
        duration: offer.duration,
        status: "PENDING",
        reason: "Solicitud desde la lista de espera",
      },
      include: {
        doctor: { select: { userId: true, user: { select: { name: true } } } },
        patient: { select: { phone: true, user: { select: { name: true } } } },
      },
    });
    await tx.waitlistEntry.update({
      where: { id: offer.entryId },
      data: { status: "BOOKED" },
    });
    await tx.waitlistOffer.update({
      where: { id: offer.id },
      data: { status: "BOOKED", appointmentId: appointment.id },
    });
    await tx.waitlistRelease.update({
      where: { id: offer.releaseId },
      data: { readyAt: now },
    });
    await cancelOfferMessage(tx, offer.id);
    await recordAppointmentLifecycleEvent(tx, {
      clinicId,
      appointmentId: appointment.id,
      patientId,
      doctorId,
      actorUserId: userId,
      eventType: "CREATED",
      toStatus: appointment.status,
      scheduledAt: appointment.date,
      scheduledTime: appointment.time,
    });
    await scheduleAppointmentReminders(tx, appointment, now);
    await tx.notification.createMany({
      data: [appointment.doctor.userId, userId].map((recipientUserId) => ({
        clinicId,
        doctorId,
        patientId,
        recipientUserId,
        appointmentId: appointment.id,
        type: "APPOINTMENT_BOOKED",
        title: "Solicitud de cita",
        message: `Se solicitó una cita para el ${date} a las ${offer.time} desde la lista de espera.`,
      })),
    });
    return { status: "BOOKED", appointmentId: appointment.id } as const;
  });
}
