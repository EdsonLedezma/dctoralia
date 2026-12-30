import type Stripe from "stripe";
import type { PrismaClient, SubscriptionPlan } from "@prisma/client";
import { withBillingLock } from "~/server/domain/subscriptions/billing-lock";
import { subscriptionStatus } from "~/server/domain/subscriptions/billing-policy";
import { getSubscriptionPlan } from "~/server/domain/subscriptions/subscription-plan";
import { billingPrices, stripeClient } from "./stripe-client";

export async function processStripeWebhook(
  db: PrismaClient,
  event: Stripe.Event,
) {
  if (
    event.type !== "customer.subscription.created" &&
    event.type !== "customer.subscription.updated" &&
    event.type !== "customer.subscription.deleted"
  )
    return;
  if (
    await db.billingWebhookEvent.findUnique({
      where: { id: event.id },
      select: { id: true },
    })
  )
    return;
  const incoming = event.data.object;
  const customerId =
    typeof incoming.customer === "string"
      ? incoming.customer
      : incoming.customer.id;
  const clinicId = incoming.metadata.clinicId;
  if (!clinicId) return; // Not a Docallia subscription.
  const local = await db.clinicSubscription.findUnique({
    where: { clinicId },
    select: { providerCustomerId: true },
  });
  if (!local || local.providerCustomerId !== customerId)
    throw new Error("BILLING_CUSTOMER_MISMATCH");

  await withBillingLock(db, clinicId, async (current, token) => {
    // Fetch while holding the shared checkout/webhook lease. Arrival order is not authoritative.
    const subscription = await stripeClient().subscriptions.retrieve(
      incoming.id,
    );
    const items = subscription.items.data;
    const prices = billingPrices();
    const baseItem = items.find((candidate) =>
      (["PRO", "AGENTIC", "ENTERPRISE", "CUSTOM"] as const).some(
        (key) => prices[key] && prices[key] === candidate.price.id,
      ),
    );
    const plan = (["PRO", "AGENTIC", "ENTERPRISE", "CUSTOM"] as const).find(
      (key) => prices[key] && prices[key] === baseItem?.price.id,
    ) as SubscriptionPlan | undefined;
    const extraDoctorItem = items.find(
      (candidate) => candidate.price.id === prices.ENTERPRISE_DOCTOR,
    );
    const item = baseItem;
    const doctorSeatCount =
      plan === "ENTERPRISE" ? 3 + (extraDoctorItem?.quantity ?? 0) : 1;
    if (
      !plan ||
      !item ||
      item.quantity !== 1 ||
      (plan === "ENTERPRISE"
        ? items.length !== (extraDoctorItem ? 2 : 1) ||
          (extraDoctorItem !== undefined &&
            (typeof extraDoctorItem.quantity !== "number" ||
              extraDoctorItem.quantity < 1 ||
              extraDoctorItem.quantity > 97))
        : items.length !== 1 || extraDoctorItem !== undefined)
    )
      throw new Error("BILLING_UNRECOGNIZED_PRICE");
    if (
      item.price.currency !== "mxn" ||
      item.price.recurring?.interval !== "month" ||
      item.price.recurring.interval_count !== 1 ||
      (plan === "PRO" && item.price.unit_amount !== 80_000) ||
      (plan === "AGENTIC" && item.price.unit_amount !== 120_000) ||
      (plan === "ENTERPRISE" && item.price.unit_amount !== 250_000) ||
      (extraDoctorItem &&
        (extraDoctorItem.price.currency !== "mxn" ||
          extraDoctorItem.price.recurring?.interval !== "month" ||
          extraDoctorItem.price.recurring.interval_count !== 1 ||
          extraDoctorItem.price.unit_amount !== 40_000))
    )
      throw new Error("BILLING_INVALID_PRICE");
    if (
      current.providerSubscriptionId &&
      current.providerSubscriptionId !== subscription.id &&
      current.status !== "CANCELED"
    ) {
      // Old canceled subscription retries must not replace the new subscription.
      if (subscription.status === "canceled") return;
      throw new Error("BILLING_SUBSCRIPTION_CONFLICT");
    }
    const definition = getSubscriptionPlan(plan);
    const status = subscription.pause_collection
      ? "PAUSED"
      : subscriptionStatus(subscription.status);
    const periodStart = new Date(item.current_period_start * 1000);
    const periodEnd = new Date(item.current_period_end * 1000);
    await db.$transaction(async (tx) => {
      if (
        await tx.billingWebhookEvent.findUnique({
          where: { id: event.id },
          select: { id: true },
        })
      )
        return;
      // An unfinished first payment is not a contract: the free trial goes on
      // with its own plan and the owner can open Checkout again.
      const unpaid = ["incomplete", "incomplete_expired"].includes(
        subscription.status,
      );
      if (
        unpaid &&
        current.status === "TRIALING" &&
        current.trialEndsAt &&
        !current.providerSubscriptionId
      ) {
        if (subscription.status === "incomplete_expired")
          await tx.clinicSubscription.update({
            where: {
              id: current.id,
              billingLockToken: token,
              billingLockUntil: { gt: new Date() },
            },
            data: {
              checkoutSessionId: null,
              checkoutAttempt: { increment: 1 },
            },
          });
        await tx.billingWebhookEvent.create({
          data: { id: event.id, eventType: event.type },
        });
        return;
      }
      // Cancelling before the first charge returns to the free trial.
      // It ends on its original date, so repeating this never extends it.
      const freeTrialEndsAt = current.freeTrialEndsAt;
      const backToTrial =
        status === "CANCELED" &&
        subscription.trial_end !== null &&
        subscription.trial_end * 1000 > Date.now() &&
        freeTrialEndsAt !== null &&
        freeTrialEndsAt > new Date();
      await tx.clinicSubscription.update({
        where: {
          id: current.id,
          billingLockToken: token,
          billingLockUntil: { gt: new Date() },
        },
        data: {
          provider: "stripe",
          providerSubscriptionId: subscription.id,
          plan,
          doctorSeatCount,
          status,
          trialEndsAt: null,
          monthlyPriceMxn:
            item.price.unit_amount !== null &&
            item.price.unit_amount % 100 === 0 &&
            (extraDoctorItem?.price.unit_amount ?? 0) % 100 === 0
              ? (item.price.unit_amount +
                  (extraDoctorItem?.price.unit_amount ?? 0) *
                    (extraDoctorItem?.quantity ?? 0)) /
                100
              : null,
          includedMessagingMxn:
            plan === "PRO" || current.plan !== plan
              ? definition.includedMessagingMxn
              : current.includedMessagingMxn,
          customDevelopmentEnabled: definition.customDevelopmentEnabled,
          extendedMessagingEnabled: definition.extendedMessagingEnabled,
          voiceAgentEnabled: plan === "AGENTIC",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: subscription.cancel_at_period_end,
          ...(status === "CANCELED"
            ? { checkoutSessionId: null, checkoutAttempt: { increment: 1 } }
            : {}),
          ...(backToTrial
            ? {
                status: "TRIALING" as const,
                trialEndsAt: freeTrialEndsAt,
                plan: "PRO" as const,
                doctorSeatCount: 1,
                monthlyPriceMxn: getSubscriptionPlan("PRO").monthlyPriceMxn,
                includedMessagingMxn:
                  getSubscriptionPlan("PRO").includedMessagingMxn,
                providerSubscriptionId: null,
                currentPeriodStart: null,
                currentPeriodEnd: null,
                cancelAtPeriodEnd: false,
                voiceAgentEnabled: false,
              }
            : {}),
        },
      });
      await tx.subscriptionUsagePeriod.upsert({
        where: {
          clinicSubscriptionId_periodStart: {
            clinicSubscriptionId: current.id,
            periodStart,
          },
        },
        create: { clinicSubscriptionId: current.id, periodStart, periodEnd },
        update: { periodEnd },
      });
      await tx.billingWebhookEvent.create({
        data: { id: event.id, eventType: event.type },
      });
    });
  });
}
