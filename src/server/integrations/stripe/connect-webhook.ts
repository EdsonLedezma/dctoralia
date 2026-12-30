import { Prisma, type PrismaClient } from "@prisma/client";
import type Stripe from "stripe";
import { recordAppointmentLifecycleEvent } from "~/server/domain/appointments/lifecycle";
import {
  appointmentTimeZone,
  calendarDay,
  clinicInstant,
} from "~/server/domain/availability/clinic-time";
import { getDoctorAvailability } from "~/server/domain/availability/doctor-availability";
import { scheduleAppointmentReminders } from "~/server/domain/messaging/appointment-reminders";
import {
  queueAppointmentConfirmation,
  queueBookingReceived,
} from "~/server/domain/patient-portal/appointment-confirmed";

export function accountStatus(account: Stripe.Account) {
  return {
    detailsSubmitted: account.details_submitted ?? false,
    chargesEnabled: account.charges_enabled ?? false,
    payoutsEnabled: account.payouts_enabled ?? false,
  };
}

function objectId(reference: { id: string } | string | null) {
  return typeof reference === "string" ? reference : reference?.id;
}

export async function processConnectWebhook(
  db: PrismaClient,
  event: Stripe.Event,
  stripe: Pick<Stripe, "accounts" | "refunds">,
  now = new Date(),
) {
  const accountId = event.account;
  if (!accountId) return;
  return db.$transaction(
    async (tx) => {
      const inserted = await tx.connectWebhookEvent.createMany({
        data: { id: event.id },
        skipDuplicates: true,
      });
      if (!inserted.count) return;

      if (event.type === "account.updated") {
        if (event.data.object.id !== accountId) return;
        const stored = await tx.clinicPaymentAccount.findUnique({
          where: { stripeAccountId: accountId },
        });
        if (!stored) return;
        // Fetch current state so replaying an older event cannot undo onboarding.
        const account = await stripe.accounts.retrieve(accountId);
        await tx.clinicPaymentAccount.updateMany({
          where: { stripeAccountId: accountId },
          data: accountStatus(account),
        });
        return;
      }

      if (event.type === "charge.refunded") {
        const charge = event.data.object;
        const intentId = objectId(charge.payment_intent);
        if (!intentId || charge.currency !== "mxn") return;
        const payment = await tx.appointmentPayment.findFirst({
          where: {
            externalPaymentId: intentId,
            source: "ONLINE",
            appointment: { depositStripeAccountId: accountId },
          },
        });
        if (!payment) {
          const { appointmentId, clinicId } = charge.metadata;
          if (
            appointmentId &&
            clinicId &&
            (await tx.appointment.findFirst({
              where: {
                id: appointmentId,
                clinicId,
                depositStripeAccountId: accountId,
              },
              select: { id: true },
            }))
          )
            throw new Error("Checkout reconciliation pending");
          return;
        }
        if (payment.voidedAt || charge.amount_refunded <= payment.refundedCents)
          return;
        // Confirm succeeded refunds only. Pending card refunds can later fail.
        const refunds = await stripe.refunds
          .list({ charge: charge.id, limit: 100 }, { stripeAccount: accountId })
          .autoPagingToArray({ limit: 1_000 });
        const refundedCents = Math.min(
          payment.amountCents,
          refunds.reduce(
            (total, refund) =>
              total + (refund.status === "succeeded" ? refund.amount : 0),
            0,
          ),
        );
        if (
          refunds.some(
            ({ status }) =>
              status === "pending" || status === "requires_action",
          )
        )
          throw new Error("Refund settlement pending");
        if (refundedCents <= payment.refundedCents) return;
        const full = refundedCents === payment.amountCents;
        await tx.appointmentPayment.update({
          where: { id: payment.id },
          data: {
            refundedCents,
            ...(full
              ? {
                  voidedAt: new Date(event.created * 1000),
                  voidReason: "Reembolso en Stripe",
                }
              : {}),
          },
        });
        if (full)
          await tx.appointment.update({
            where: { id: payment.appointmentId },
            data: { refundPending: false },
          });
        return;
      }

      if (
        event.type !== "checkout.session.completed" &&
        event.type !== "checkout.session.expired"
      )
        return;
      const session = event.data.object;
      const appointmentId = session.metadata?.appointmentId;
      const clinicId = session.metadata?.clinicId;
      if (!appointmentId || !clinicId || session.mode !== "payment") return;
      const appointment = await tx.appointment.findFirst({
        where: {
          id: appointmentId,
          clinicId,
          depositStripeAccountId: accountId,
        },
        include: {
          clinic: { select: { timezone: true } },
          location: { select: { timezone: true } },
          doctor: {
            select: {
              userId: true,
              user: { select: { name: true } },
              bookingSettings: true,
              clinic: { select: { timezone: true } },
            },
          },
          patient: {
            select: {
              userId: true,
              phone: true,
              user: { select: { name: true } },
            },
          },
        },
      });
      if (!appointment?.paymentHoldUntil) return;
      if (event.type === "checkout.session.expired") {
        await tx.appointment.updateMany({
          where: {
            id: appointment.id,
            status: "PENDING",
            paymentHoldUntil: { not: null },
          },
          data: { status: "CANCELLED" },
        });
        return;
      }
      const externalPaymentId = objectId(session.payment_intent);
      const amountCents = session.amount_total;
      if (
        session.payment_status !== "paid" ||
        !externalPaymentId ||
        !amountCents ||
        session.currency !== "mxn" ||
        amountCents !== appointment.depositAmountCents
      )
        return;

      const startDate = calendarDay(appointment.date);
      const start = clinicInstant(
        startDate,
        appointment.time,
        appointmentTimeZone(appointment),
      );
      let canBook = appointment.status === "PENDING" && !!start && start > now;
      if (canBook) {
        const [slot] = await getDoctorAvailability(tx, {
          doctorId: appointment.doctorId,
          clinicId,
          startDate,
          duration: appointment.duration,
          modality: appointment.modality,
          candidateTime: appointment.time,
          excludeAppointmentId: appointment.id,
          now,
        });
        canBook =
          !!slot?.available &&
          (slot.block.location?.id ?? null) === appointment.locationId;
      }
      const settings = appointment.doctor.bookingSettings;
      const status = canBook
        ? settings?.clinicId === clinicId && settings.autoConfirm
          ? "CONFIRMED"
          : "PENDING"
        : "CANCELLED";
      await tx.appointmentPayment.create({
        data: {
          appointmentId,
          clinicId,
          externalPaymentId,
          amountCents,
          method: "TARJETA",
          source: "ONLINE",
          paidAt: new Date(event.created * 1000),
        },
      });
      const updated = await tx.appointment.update({
        where: { id: appointment.id },
        data: { status, paymentHoldUntil: null, refundPending: !canBook },
      });
      if (status !== appointment.status)
        await recordAppointmentLifecycleEvent(tx, {
          clinicId,
          appointmentId,
          patientId: appointment.patientId,
          doctorId: appointment.doctorId,
          actorUserId: null,
          eventType: "STATUS_CHANGED",
          fromStatus: appointment.status,
          toStatus: status,
          scheduledAt: appointment.date,
          scheduledTime: appointment.time,
        });
      if (canBook) {
        await scheduleAppointmentReminders(tx, {
          ...updated,
          patient: appointment.patient,
          doctor: appointment.doctor,
        });
        if (status === "CONFIRMED")
          await queueAppointmentConfirmation(tx, updated);
        else await queueBookingReceived(tx, updated);
        await tx.notification.createMany({
          data: [
            {
              recipientUserId: appointment.doctor.userId,
              title: "Nueva cita con anticipo pagado",
              type: "APPOINTMENT_BOOKED",
            },
            {
              recipientUserId: appointment.patient.userId,
              title:
                status === "CONFIRMED"
                  ? "Tu cita está confirmada"
                  : "Anticipo recibido",
              type:
                status === "CONFIRMED"
                  ? "APPOINTMENT_CONFIRMED"
                  : "APPOINTMENT_BOOKED",
            },
          ].map((entry) => ({
            ...entry,
            clinicId,
            appointmentId,
            patientId: appointment.patientId,
            doctorId: appointment.doctorId,
            type: entry.type as "APPOINTMENT_BOOKED" | "APPOINTMENT_CONFIRMED",
            message: `Cita para el ${startDate} a las ${appointment.time}.`,
          })),
        });
      }
      return canBook ? undefined : { id: appointmentId, clinicId };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 30_000,
    },
  );
}
