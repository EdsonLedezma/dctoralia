import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { env } from "~/env";
import {
  depositAmount,
  holdDurationMs,
  minimumDepositCents,
} from "~/server/domain/payments/deposit";
import { stripeClient } from "./stripe-client";

export const connectConfigured = () =>
  env.DEMO_MODE !== "true" &&
  Boolean(
    env.STRIPE_SECRET_KEY && env.STRIPE_CONNECT_WEBHOOK_SECRET && env.APP_URL,
  );

type ServiceScope = { id: string; doctorId: string; clinicId: string };

export async function onlineDepositQuote(
  db: Prisma.TransactionClient,
  scope: ServiceScope,
) {
  if (!connectConfigured()) return null;
  const service = await db.service.findFirst({
    where: {
      ...scope,
      isActive: true,
      clinic: { paymentAccount: { chargesEnabled: true } },
    },
    select: {
      priceCents: true,
      depositMode: true,
      depositValue: true,
      depositRequired: true,
      clinic: {
        select: { paymentAccount: { select: { stripeAccountId: true } } },
      },
    },
  });
  const accountId = service?.clinic?.paymentAccount?.stripeAccountId;
  if (!service || !accountId) return null;
  const amountCents = depositAmount(
    service.priceCents,
    service.depositMode,
    service.depositValue,
  );
  if (amountCents < minimumDepositCents) return null;
  return {
    accountId,
    amountCents,
    required: service.depositRequired,
    remainingCents: service.priceCents - amountCents,
  };
}

export async function paymentHold(
  tx: Prisma.TransactionClient,
  scope: ServiceScope,
  payDeposit: boolean,
  now = new Date(),
) {
  const quote = await onlineDepositQuote(tx, scope);
  if (!quote || (!quote.required && !payDeposit)) return undefined;
  return {
    paymentHoldUntil: new Date(
      Math.floor((now.getTime() + holdDurationMs) / 1000) * 1000,
    ),
    depositAmountCents: quote.amountCents,
    depositStripeAccountId: quote.accountId,
    depositStatusToken: randomUUID(),
  };
}

export async function startDepositCheckout(
  db: PrismaClient,
  appointment: {
    id: string;
    clinicId: string | null;
    doctorId: string;
    paymentHoldUntil: Date | null;
    depositAmountCents: number | null;
    depositStripeAccountId: string | null;
    depositStatusToken: string | null;
  },
  createSession = (
    parameters: Parameters<
      ReturnType<typeof stripeClient>["checkout"]["sessions"]["create"]
    >[0],
    options: Parameters<
      ReturnType<typeof stripeClient>["checkout"]["sessions"]["create"]
    >[1],
  ) => stripeClient().checkout.sessions.create(parameters, options),
) {
  const {
    id,
    clinicId,
    doctorId,
    paymentHoldUntil,
    depositAmountCents,
    depositStripeAccountId,
    depositStatusToken,
  } = appointment;
  if (
    !paymentHoldUntil ||
    !clinicId ||
    !depositStripeAccountId ||
    !depositAmountCents ||
    !depositStatusToken
  )
    return null;
  try {
    const booking = new URL(`/book-appointment/${doctorId}`, env.APP_URL);
    booking.searchParams.set("anticipo", depositStatusToken);
    const success = booking.toString();
    booking.searchParams.set("checkout", "regreso");
    const metadata = { appointmentId: id, clinicId };
    const fee = Math.min(
      Number(env.STRIPE_CONNECT_APPLICATION_FEE_CENTS ?? 0),
      depositAmountCents - 1,
    );
    const session = await createSession(
      {
        mode: "payment",
        locale: "es-419",
        payment_method_types: ["card"],
        expires_at: Math.floor(paymentHoldUntil.getTime() / 1000),
        line_items: [
          {
            quantity: 1,
            price_data: {
              unit_amount: depositAmountCents,
              currency: "mxn",
              product_data: { name: "Anticipo de cita" },
            },
          },
        ],
        metadata,
        payment_intent_data: {
          metadata,
          ...(fee > 0 ? { application_fee_amount: fee } : {}),
        },
        success_url: success,
        cancel_url: booking.toString(),
      },
      {
        stripeAccount: depositStripeAccountId,
        idempotencyKey: `appointment-deposit:${id}`,
      },
    );
    if (!session.url) throw new Error("Stripe Checkout URL unavailable");
    return session.url;
  } catch {
    // If Stripe already created a session, its webhook can still reconcile a late charge.
    await db.appointment.updateMany({
      where: { id, clinicId, status: "PENDING", paymentHoldUntil },
      data: { status: "CANCELLED" },
    });
    throw new Error(
      "No se pudo abrir el pago del anticipo. Intenta reservar de nuevo.",
    );
  }
}
