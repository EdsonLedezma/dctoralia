import type { Prisma, PrismaClient } from "@prisma/client";
import type Stripe from "stripe";
import {
  cancellationPolicy,
  cancellationPolicySelect,
} from "~/server/domain/appointments/cancellation-policy";
import { refundAllowed } from "~/server/domain/payments/deposit";
import { stripeClient } from "./stripe-client";

export async function automaticRefundDue(
  tx: Prisma.TransactionClient,
  appointmentId: string,
  now = new Date(),
) {
  const appointment = await tx.appointment.findUnique({
    where: {
      id: appointmentId,
      payments: { some: { source: "ONLINE", voidedAt: null } },
    },
    select: cancellationPolicySelect,
  });
  if (!appointment) return false;
  const policy = cancellationPolicy(appointment);
  return refundAllowed(policy.start, policy.hours, now);
}

export async function requestDepositRefund(
  db: PrismaClient,
  scope: { id: string; clinicId: string },
  stripe: Pick<Stripe, "refunds" | "paymentIntents"> = stripeClient(),
) {
  const appointment = await db.appointment.findFirst({
    where: {
      ...scope,
      refundPending: true,
      depositStripeAccountId: { not: null },
    },
    select: {
      depositStripeAccountId: true,
      payments: {
        where: {
          source: "ONLINE",
          externalPaymentId: { not: null },
          voidedAt: null,
        },
        select: { id: true, externalPaymentId: true, refundedCents: true },
      },
    },
  });
  if (!appointment?.depositStripeAccountId) return;
  const stripeAccount = appointment.depositStripeAccountId;
  for (const payment of appointment.payments) {
    if (!payment.externalPaymentId) continue;
    const intent = await stripe.paymentIntents.retrieve(
      payment.externalPaymentId,
      {},
      { stripeAccount },
    );
    const refund = await stripe.refunds.create(
      {
        payment_intent: payment.externalPaymentId,
        ...(intent.application_fee_amount
          ? { refund_application_fee: true }
          : {}),
      },
      {
        stripeAccount,
        idempotencyKey: `appointment-refund:${payment.id}:${payment.refundedCents}`,
      },
    );
    if (refund.status === "failed" || refund.status === "canceled")
      throw new Error("Stripe refund requires reconciliation");
    // Record the void only when Stripe reports the refunded charge.
  }
}
