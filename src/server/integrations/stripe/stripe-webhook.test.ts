import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/server/db";
import { processStripeWebhook } from "./stripe-webhook";

const mocks = vi.hoisted(() => ({
  eventLookup: vi.fn(),
  eventCreate: vi.fn(),
  update: vi.fn(),
  period: vi.fn(),
  retrieve: vi.fn(),
  subscriptionLookup: vi.fn(),
  local: {
    id: "local-1",
    plan: "PRO",
    status: "ACTIVE",
    trialEndsAt: null as Date | null,
    freeTrialEndsAt: null as Date | null,
    providerSubscriptionId: "sub-1" as string | null,
    includedMessagingMxn: 150,
  },
}));
vi.mock("~/server/db", () => {
  const tx = {
    billingWebhookEvent: {
      findUnique: mocks.eventLookup,
      create: mocks.eventCreate,
    },
    clinicSubscription: {
      update: mocks.update,
      findUnique: mocks.subscriptionLookup,
    },
    subscriptionUsagePeriod: { upsert: mocks.period },
  };
  return {
    db: {
      ...tx,
      $transaction: (action: (value: typeof tx) => Promise<unknown>) =>
        action(tx),
    },
  };
});
vi.mock("./stripe-client", () => ({
  stripeClient: () => ({ subscriptions: { retrieve: mocks.retrieve } }),
  billingPrices: () => ({
    PRO: "price_pro",
    AGENTIC: "price_agentic",
    ENTERPRISE: "price_enterprise",
    ENTERPRISE_DOCTOR: "price_enterprise_doctor",
    CUSTOM: undefined,
  }),
}));
vi.mock("~/server/domain/subscriptions/billing-lock", () => ({
  withBillingLock: (
    _db: unknown,
    _clinic: string,
    action: (local: typeof mocks.local, token: string) => Promise<unknown>,
  ) => action(mocks.local, "lease-1"),
}));

// Verify the fixture through the real SDK signature parser; no network is used.
function eventFixture() {
  const stripe = new Stripe("sk_test_fixture_only");
  const payload = JSON.stringify({
    id: "evt-1",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub-1",
        customer: "cus-1",
        metadata: { clinicId: "clinic-1" },
        status: "active",
      },
    },
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: "test_secret",
  });
  return stripe.webhooks.constructEvent(payload, signature, "test_secret");
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.subscriptionLookup.mockResolvedValue({ providerCustomerId: "cus-1" });
  mocks.eventLookup.mockResolvedValue(null);
  mocks.retrieve.mockResolvedValue({
    id: "sub-1",
    status: "past_due",
    pause_collection: null,
    cancel_at_period_end: false,
    items: {
      data: [
        {
          quantity: 1,
          current_period_start: 1800000000,
          current_period_end: 1802592000,
          price: {
            id: "price_pro",
            currency: "mxn",
            unit_amount: 80000,
            recurring: { interval: "month", interval_count: 1 },
          },
        },
      ],
    },
  });
});
describe("sincronización Stripe", () => {
  it("usa estado actual del proveedor, no el snapshot recibido fuera de orden", async () => {
    await processStripeWebhook(db, eventFixture());
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ billingLockToken: "lease-1" }),
        data: expect.objectContaining({
          status: "PAST_DUE",
          includedMessagingMxn: 150,
        }),
      }),
    );
    expect(mocks.eventCreate).toHaveBeenCalledWith({
      data: { id: "evt-1", eventType: "customer.subscription.updated" },
    });
  });
  it("cancelar antes del primer cobro regresa a la prueba gratis", async () => {
    const trialEnd = Math.floor(Date.now() / 1000) + 5 * 86_400;
    const freeTrialEndsAt = new Date(Date.now() + 86_400_000);
    mocks.local.freeTrialEndsAt = freeTrialEndsAt;
    const subscription = (await mocks.retrieve()) as object;
    mocks.retrieve.mockResolvedValue({
      ...subscription,
      status: "canceled",
      trial_end: trialEnd,
    });
    await processStripeWebhook(db, eventFixture());
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "TRIALING",
          trialEndsAt: freeTrialEndsAt,
          plan: "PRO",
          providerSubscriptionId: null,
        }),
      }),
    );
    // Once the original 15 days are over, cancelling does not grant more.
    mocks.local.freeTrialEndsAt = new Date(Date.now() - 1000);
    await processStripeWebhook(db, eventFixture());
    expect(mocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "CANCELED" }),
      }),
    );
    mocks.local.freeTrialEndsAt = null;
  });
  it("no corta la prueba gratis por un primer pago sin terminar", async () => {
    const local = mocks.local;
    mocks.local = {
      ...local,
      status: "TRIALING",
      trialEndsAt: new Date("2099-01-01"),
      providerSubscriptionId: null,
    };
    try {
      const subscription = (await mocks.retrieve()) as object;
      mocks.retrieve.mockResolvedValue({
        ...subscription,
        status: "incomplete",
      });
      await processStripeWebhook(db, eventFixture());
      expect(mocks.update).not.toHaveBeenCalled();
      expect(mocks.eventCreate).toHaveBeenCalledOnce();
      mocks.retrieve.mockResolvedValue({ ...subscription, status: "active" });
      await processStripeWebhook(db, eventFixture());
      expect(mocks.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "ACTIVE",
            trialEndsAt: null,
          }),
        }),
      );
    } finally {
      mocks.local = local;
    }
  });
  it("omite eventos ya procesados", async () => {
    mocks.eventLookup.mockResolvedValue({ id: "evt-1" });
    await processStripeWebhook(db, eventFixture());
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("rechaza un cliente ajeno al workspace", async () => {
    mocks.subscriptionLookup.mockResolvedValue({
      providerCustomerId: "other-customer",
    });
    await expect(processStripeWebhook(db, eventFixture())).rejects.toThrow(
      "MISMATCH",
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("no confirma un evento si falla la persistencia", async () => {
    mocks.update.mockRejectedValue(new Error("database unavailable"));
    await expect(processStripeWebhook(db, eventFixture())).rejects.toThrow(
      "database unavailable",
    );
    expect(mocks.eventCreate).not.toHaveBeenCalled();
  });
});
