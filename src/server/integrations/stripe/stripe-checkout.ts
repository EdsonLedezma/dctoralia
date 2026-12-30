import type { PrismaClient, SubscriptionPlan } from "@prisma/client";
import { BillingError } from "~/server/domain/subscriptions/billing-error";
import { firstChargeAt } from "~/server/domain/subscriptions/subscription-plan";
import { withBillingLock } from "~/server/domain/subscriptions/billing-lock";
import { billingPrices, billingReturnUrl, stripeClient } from "./stripe-client";

export async function createCheckout(
  db: PrismaClient,
  clinicId: string,
  plan: SubscriptionPlan,
  additionalDoctorSeats = 0,
) {
  const stripe = stripeClient();
  const prices = billingPrices();
  const priceId = prices[plan];
  if (
    !Number.isInteger(additionalDoctorSeats) ||
    additionalDoctorSeats < 0 ||
    additionalDoctorSeats > 97
  )
    throw new BillingError(
      "INVALID_DOCTOR_SEATS",
      "Selecciona entre 0 y 97 doctores adicionales.",
    );
  if (plan !== "ENTERPRISE" && additionalDoctorSeats !== 0)
    throw new BillingError(
      "INVALID_DOCTOR_SEATS",
      "Los doctores adicionales solo están disponibles en Enterprise.",
    );
  if (!priceId)
    throw new BillingError(
      "PLAN_NOT_CONFIGURED",
      "Este plan requiere una cotización y configuración de precio.",
      503,
    );
  const returnUrl = billingReturnUrl();
  // Prices are selected by the server, never supplied by the browser.
  const price = await stripe.prices.retrieve(priceId);
  if (
    !price.active ||
    price.currency !== "mxn" ||
    price.recurring?.interval !== "month" ||
    price.recurring.interval_count !== 1 ||
    price.recurring.usage_type !== "licensed" ||
    price.unit_amount === null ||
    price.unit_amount % 100 !== 0 ||
    (plan === "PRO" && price.unit_amount !== 80_000) ||
    (plan === "AGENTIC" && price.unit_amount !== 120_000) ||
    (plan === "ENTERPRISE" && price.unit_amount !== 250_000)
  ) {
    throw new BillingError(
      "INVALID_PRICE_CONFIGURATION",
      "El precio de Stripe no coincide con el contrato mensual en MXN.",
      503,
    );
  }
  const lineItems: Array<{ price: string; quantity: number }> = [
    { price: priceId, quantity: 1 },
  ];
  if (plan === "ENTERPRISE" && additionalDoctorSeats > 0) {
    const doctorPriceId = prices.ENTERPRISE_DOCTOR;
    if (!doctorPriceId)
      throw new BillingError(
        "PLAN_NOT_CONFIGURED",
        "Falta configurar el precio mensual por doctor adicional.",
        503,
      );
    const doctorPrice = await stripe.prices.retrieve(doctorPriceId);
    if (
      !doctorPrice.active ||
      doctorPrice.currency !== "mxn" ||
      doctorPrice.recurring?.interval !== "month" ||
      doctorPrice.recurring.interval_count !== 1 ||
      doctorPrice.recurring.usage_type !== "licensed" ||
      doctorPrice.unit_amount !== 40_000
    )
      throw new BillingError(
        "INVALID_PRICE_CONFIGURATION",
        "El precio por doctor adicional debe ser $400 MXN mensuales.",
        503,
      );
    lineItems.push({ price: doctorPriceId, quantity: additionalDoctorSeats });
  }
  return withBillingLock(db, clinicId, async (local, token) => {
    if (plan === "ENTERPRISE") {
      const doctors = await db.doctor.count({ where: { clinicId } });
      const selectedSeats = 3 + additionalDoctorSeats;
      if (doctors > selectedSeats)
        throw new BillingError(
          "ENTERPRISE_SEAT_LIMIT",
          `Tu consultorio ya tiene ${doctors} doctores. Selecciona al menos ${Math.max(0, doctors - 3)} doctores adicionales.`,
        );
    }
    if (local.providerSubscriptionId && local.status !== "CANCELED")
      throw new BillingError(
        "SUBSCRIPTION_EXISTS",
        "Administra la suscripción existente desde el portal.",
      );
    if (plan === "PRO") {
      const [doctors, locations] = await Promise.all([
        db.doctor.count({ where: { clinicId } }),
        db.clinicLocation.count({ where: { clinicId, isActive: true } }),
      ]);
      if (doctors > 1 || locations > 1)
        throw new BillingError(
          "PRO_LIMIT",
          "Básico admite un doctor y un consultorio.",
        );
    }
    if (plan === "AGENTIC") {
      const [doctors, locations] = await Promise.all([
        db.doctor.count({ where: { clinicId } }),
        db.clinicLocation.count({ where: { clinicId, isActive: true } }),
      ]);
      if (doctors > 1 || locations > 1)
        throw new BillingError(
          "AGENTIC_LIMIT",
          "Agentic IA admite un doctor y un consultorio.",
        );
    }
    let attempt = local.checkoutAttempt;
    if (local.checkoutSessionId) {
      const existing = await stripe.checkout.sessions.retrieve(
        local.checkoutSessionId,
      );
      if (existing.status === "open" && existing.url) {
        if (existing.metadata?.plan !== plan)
          throw new BillingError(
            "CHECKOUT_ALREADY_OPEN",
            "Ya tienes un Checkout abierto para otro plan. Complétalo o espera a que expire.",
          );
        if (
          (existing.metadata?.additionalDoctorSeats ?? "0") !==
          String(additionalDoctorSeats)
        )
          throw new BillingError(
            "CHECKOUT_ALREADY_OPEN",
            "Ya tienes un Checkout abierto con otra cantidad de doctores. Complétalo o espera a que expire.",
          );
        return { url: existing.url };
      }
      if (existing.status === "complete")
        throw new BillingError(
          "PAYMENT_PROCESSING",
          "Estamos esperando la confirmación de Stripe.",
        );
      attempt += 1;
      await db.clinicSubscription.update({
        where: { id: local.id, billingLockToken: token },
        data: { checkoutAttempt: attempt, checkoutSessionId: null },
      });
    }
    const customerId =
      local.providerCustomerId ??
      (
        await stripe.customers.create(
          { metadata: { clinicId } },
          { idempotencyKey: `customer-${local.id}` },
        )
      ).id;
    await db.clinicSubscription.update({
      where: { id: local.id, billingLockToken: token },
      data: { provider: "stripe", providerCustomerId: customerId },
    });
    const existingSubscriptions = await stripe.subscriptions.list({
      customer: customerId,
      status: "all",
      limit: 100,
    });
    if (
      existingSubscriptions.data.some(
        (item) =>
          item.status !== "canceled" && item.status !== "incomplete_expired",
      )
    ) {
      throw new BillingError(
        "PAYMENT_PROCESSING",
        "Stripe ya tiene una suscripción para este workspace. Espera la sincronización o revisa el portal.",
      );
    }
    // Subscribing early never costs the doctor the days left in the free trial.
    const trialEnd = firstChargeAt(local);
    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: customerId,
        line_items: lineItems,
        client_reference_id: clinicId,
        metadata: {
          clinicId,
          plan,
          additionalDoctorSeats: String(additionalDoctorSeats),
        },
        subscription_data: {
          ...(trialEnd ? { trial_end: trialEnd } : {}),
          metadata: {
            clinicId,
            plan,
            additionalDoctorSeats: String(additionalDoctorSeats),
          },
        },
        success_url: `${returnUrl}?checkout=returned`,
        cancel_url: returnUrl,
      },
      { idempotencyKey: `checkout-${local.id}-${attempt}` },
    );
    if (!session.url)
      throw new BillingError(
        "CHECKOUT_UNAVAILABLE",
        "Stripe no pudo abrir Checkout.",
        502,
      );
    await db.clinicSubscription.update({
      where: { id: local.id, billingLockToken: token },
      data: { checkoutSessionId: session.id },
    });
    return { url: session.url };
  });
}

export async function createBillingPortal(db: PrismaClient, clinicId: string) {
  const subscription = await db.clinicSubscription.findUnique({
    where: { clinicId },
    select: { providerCustomerId: true },
  });
  if (!subscription?.providerCustomerId)
    throw new BillingError(
      "CUSTOMER_NOT_FOUND",
      "Primero inicia una suscripción.",
      404,
    );
  const session = await stripeClient().billingPortal.sessions.create({
    customer: subscription.providerCustomerId,
    return_url: billingReturnUrl(),
  });
  return { url: session.url };
}
