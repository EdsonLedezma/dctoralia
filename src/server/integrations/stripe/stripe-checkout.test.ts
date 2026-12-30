import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "~/server/db";
import { createCheckout } from "./stripe-checkout";

const mocks = vi.hoisted(() => ({
  price: vi.fn(),
  customer: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  subscriptions: vi.fn(),
  local: {
    id: "subscription-1",
    checkoutAttempt: 0,
    checkoutSessionId: null as string | null,
    providerCustomerId: null as string | null,
    providerSubscriptionId: null as string | null,
    status: "PAUSED",
    trialEndsAt: null as Date | null,
  },
}));
vi.mock("~/server/db", () => ({
  db: {
    clinicSubscription: { update: vi.fn() },
    doctor: { count: vi.fn() },
    clinicLocation: { count: vi.fn() },
  },
}));
vi.mock("./stripe-client", () => ({
  stripeClient: () => ({
    prices: { retrieve: mocks.price },
    customers: { create: mocks.customer },
    checkout: { sessions: { create: mocks.create, retrieve: mocks.retrieve } },
    subscriptions: { list: mocks.subscriptions },
  }),
  billingPrices: () => ({
    PRO: "price_pro",
    AGENTIC: "price_agentic",
    ENTERPRISE: undefined,
    ENTERPRISE_DOCTOR: undefined,
    CUSTOM: undefined,
  }),
  billingReturnUrl: () => "https://dopilot.example/dashboard/workspace",
}));
vi.mock("~/server/domain/subscriptions/billing-lock", () => ({
  withBillingLock: (
    _db: unknown,
    _clinicId: string,
    action: (local: typeof mocks.local, token: string) => Promise<unknown>,
  ) => action(mocks.local, "token"),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.local = {
    id: "subscription-1",
    checkoutAttempt: 0,
    checkoutSessionId: null,
    providerCustomerId: null,
    providerSubscriptionId: null,
    status: "PAUSED",
    trialEndsAt: null,
  };
  mocks.price.mockResolvedValue({
    active: true,
    currency: "mxn",
    unit_amount: 80000,
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  });
  mocks.customer.mockResolvedValue({ id: "customer-1" });
  mocks.subscriptions.mockResolvedValue({ data: [] });
  mocks.create.mockResolvedValue({
    id: "checkout-1",
    url: "https://checkout.stripe.com/test",
  });
  vi.mocked(db.doctor.count).mockResolvedValue(1);
  vi.mocked(db.clinicLocation.count).mockResolvedValue(1);
});
describe("Checkout sin cobros reales", () => {
  it.each([
    ["conserva los días que faltan", 10, (end: number) => end],
    ["respeta el mínimo de 48 horas de Stripe", 1, null],
  ])("al contratar en la prueba %s", async (_name, days, expected) => {
    const trialEndsAt = new Date(Date.now() + days * 86_400_000);
    mocks.local.status = "TRIALING";
    mocks.local.trialEndsAt = trialEndsAt;
    await createCheckout(db, "clinic-1", "PRO");
    const [params] = mocks.create.mock.calls[0] as [
      { subscription_data: { trial_end?: number } },
    ];
    const end = Math.floor(trialEndsAt.getTime() / 1000);
    const charged = params.subscription_data.trial_end ?? 0;
    if (expected) expect(charged).toBe(expected(end));
    else expect(charged).toBeGreaterThan(Date.now() / 1000 + 48 * 3600);
  });
  it("cobra de inmediato si la prueba ya terminó", async () => {
    mocks.local.status = "TRIALING";
    mocks.local.trialEndsAt = new Date(Date.now() - 1000);
    await createCheckout(db, "clinic-1", "PRO");
    const [params] = mocks.create.mock.calls[0] as [
      { subscription_data: object },
    ];
    expect(params.subscription_data).not.toHaveProperty("trial_end");
  });
  it("valida Agentic IA a 1,200 MXN al mes", async () => {
    mocks.price.mockResolvedValue({
      active: true,
      currency: "mxn",
      unit_amount: 120000,
      recurring: {
        interval: "month",
        interval_count: 1,
        usage_type: "licensed",
      },
    });
    await expect(createCheckout(db, "clinic-1", "AGENTIC")).resolves.toEqual({
      url: "https://checkout.stripe.com/test",
    });
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_agentic", quantity: 1 }],
      }),
      { idempotencyKey: "checkout-subscription-1-0" },
    );
  });
  it("no duplica suscripciones si el webhook aún no actualizó la base", async () => {
    mocks.subscriptions.mockResolvedValue({ data: [{ status: "active" }] });
    await expect(createCheckout(db, "clinic-1", "PRO")).rejects.toThrow(
      "ya tiene una suscripción",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("usa precio del servidor, MXN y claves idempotentes", async () => {
    await expect(createCheckout(db, "clinic-1", "PRO")).resolves.toEqual({
      url: "https://checkout.stripe.com/test",
    });
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        customer: "customer-1",
        line_items: [{ price: "price_pro", quantity: 1 }],
      }),
      { idempotencyKey: "checkout-subscription-1-0" },
    );
    expect(db.clinicSubscription.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ACTIVE" }),
      }),
    );
  });
  it("permite contratar durante la prueba gratis", async () => {
    mocks.local.status = "TRIALING";
    await expect(createCheckout(db, "clinic-1", "PRO")).resolves.toEqual({
      url: "https://checkout.stripe.com/test",
    });
  });
  it("reutiliza una sesión abierta", async () => {
    mocks.local.checkoutSessionId = "checkout-1";
    mocks.retrieve.mockResolvedValue({
      status: "open",
      url: "https://checkout.stripe.com/existing",
      metadata: { plan: "PRO" },
    });
    await expect(createCheckout(db, "clinic-1", "PRO")).resolves.toEqual({
      url: "https://checkout.stripe.com/existing",
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("no abre otro cobro mientras espera webhook", async () => {
    mocks.local.checkoutSessionId = "checkout-1";
    mocks.retrieve.mockResolvedValue({ status: "complete" });
    await expect(createCheckout(db, "clinic-1", "PRO")).rejects.toThrow(
      "confirmación",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("bloquea precios incorrectos y planes sin cotización", async () => {
    mocks.price.mockResolvedValue({
      active: true,
      currency: "usd",
      unit_amount: 80000,
    });
    await expect(createCheckout(db, "clinic-1", "PRO")).rejects.toThrow(
      "contrato",
    );
    await expect(createCheckout(db, "clinic-1", "CUSTOM")).rejects.toThrow(
      "cotización",
    );
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("evita bajar a Pro un workspace con varios doctores", async () => {
    vi.mocked(db.doctor.count).mockResolvedValue(2);
    await expect(createCheckout(db, "clinic-1", "PRO")).rejects.toThrow(
      "un doctor",
    );
  });
});
