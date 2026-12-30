import type { Prisma, PrismaClient } from "@prisma/client";
import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "~/app/api/integrations/stripe/connect/webhook/route";
import { paymentHold, startDepositCheckout } from "./connect-checkout";
import { processConnectWebhook } from "./connect-webhook";
import { requestDepositRefund } from "./connect-refunds";

const mocks = vi.hoisted(() => ({
  env: {
    STRIPE_SECRET_KEY: "",
    STRIPE_CONNECT_WEBHOOK_SECRET: "",
    APP_URL: "https://dopilot.example",
    STRIPE_CONNECT_APPLICATION_FEE_CENTS: 100,
  },
  db: { $transaction: vi.fn() },
  availability: vi.fn(),
  reminders: vi.fn(),
  confirmation: vi.fn(),
  received: vi.fn(),
}));

vi.mock("~/env", () => ({ env: mocks.env }));
vi.mock("~/server/db", () => ({ db: mocks.db }));
vi.mock("~/server/domain/availability/doctor-availability", () => ({
  getDoctorAvailability: mocks.availability,
}));
vi.mock("~/server/domain/messaging/appointment-reminders", () => ({
  scheduleAppointmentReminders: mocks.reminders,
}));
vi.mock("~/server/domain/patient-portal/appointment-confirmed", () => ({
  queueAppointmentConfirmation: mocks.confirmation,
  queueBookingReceived: mocks.received,
}));

const stripe = new Stripe("sk_test_unit");
const now = new Date("2026-12-24T18:00:00Z");
const serviceScope = { id: "service", doctorId: "doctor", clinicId: "clinic" };
const holdUntil = new Date(now.getTime() + 31 * 60_000);
const paidSession = {
  id: "cs_test_1",
  object: "checkout.session",
  mode: "payment",
  metadata: { clinicId: "clinic", appointmentId: "appointment" },
  payment_status: "paid",
  payment_intent: "pi_deposit",
  amount_total: 2_500,
  currency: "mxn",
};

function event(
  type = "checkout.session.completed",
  object: object = paidSession,
) {
  return {
    id: `evt_${type}`,
    type,
    account: "acct_clinic",
    created: now.getTime() / 1000,
    data: { object },
  } as Stripe.Event;
}

function fixture(modality: "PRESENCIAL" | "VIDEO" = "PRESENCIAL") {
  const seenEvents = new Set<string>();
  const tx = {
    connectWebhookEvent: {
      createMany: vi.fn(({ data }: { data: { id: string } }) => {
        if (seenEvents.has(data.id)) return { count: 0 };
        seenEvents.add(data.id);
        return { count: 1 };
      }),
    },
    doctor: {
      findUnique: vi.fn().mockResolvedValue({
        clinicId: "clinic",
        bookingSettings: null,
      }),
    },
    appointment: {
      findFirst: vi.fn().mockResolvedValue({
        id: "appointment",
        status: "PENDING",
        paymentHoldUntil: holdUntil,
        depositAmountCents: 2_500,
        depositStripeAccountId: "acct_clinic",
        clinicId: "clinic",
        doctorId: "doctor",
        patientId: "patient",
        date: new Date("2026-12-25"),
        time: "13:00",
        duration: 30,
        modality,
        locationId: modality === "VIDEO" ? null : "site",
        clinic: { timezone: "America/Mexico_City" },
        location: null,
        patient: { userId: "patient-user" },
        doctor: {
          userId: "doctor-user",
          bookingSettings: { clinicId: "clinic", autoConfirm: true },
        },
      }),
      update: vi.fn().mockResolvedValue({ id: "appointment" }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    appointmentPayment: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    appointmentLifecycleEvent: { create: vi.fn() },
    notification: { createMany: vi.fn() },
    service: { findFirst: vi.fn() },
  };
  const db = {
    ...tx,
    $transaction: (run: (client: unknown) => unknown) => run(tx),
  } as unknown as PrismaClient;
  return { db, tx };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.STRIPE_SECRET_KEY = "";
  mocks.env.STRIPE_CONNECT_WEBHOOK_SECRET = "";
  mocks.availability.mockResolvedValue([
    { available: true, block: { location: { id: "site" } } },
  ]);
});

describe("Checkout directo", () => {
  it("omite la retención sin configuración y también para un anticipo opcional que se omite", async () => {
    const { tx } = fixture();
    const db = tx as unknown as Prisma.TransactionClient;
    expect(await paymentHold(db, serviceScope, true, now)).toBeUndefined();
    expect(tx.service.findFirst).not.toHaveBeenCalled();
    expect(
      await startDepositCheckout(fixture().db, {
        id: "appointment",
        clinicId: "clinic",
        doctorId: "doctor",
        paymentHoldUntil: null,
        depositAmountCents: null,
        depositStripeAccountId: null,
        depositStatusToken: null,
      }),
    ).toBeNull();

    mocks.env.STRIPE_SECRET_KEY = "sk_test_unit";
    mocks.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_unit";
    tx.service.findFirst.mockResolvedValue({
      priceCents: 10_000,
      depositMode: "PERCENTAGE",
      depositValue: 25,
      depositRequired: false,
      clinic: { paymentAccount: { stripeAccountId: "acct_clinic" } },
    });
    expect(await paymentHold(db, serviceScope, false, now)).toBeUndefined();
    expect(await paymentHold(db, serviceScope, true, now)).toMatchObject({
      paymentHoldUntil: holdUntil,
      depositAmountCents: 2_500,
      depositStripeAccountId: "acct_clinic",
    });
  });

  it("cobra en MXN en la cuenta de la clínica con la clave de idempotencia de la cita", async () => {
    const { db } = fixture();
    const create = vi
      .fn()
      .mockResolvedValue({ url: "https://checkout.stripe.com/test" });
    const url = await startDepositCheckout(
      db,
      {
        id: "appointment",
        clinicId: "clinic",
        doctorId: "doctor",
        paymentHoldUntil: holdUntil,
        depositAmountCents: 2_500,
        depositStripeAccountId: "acct_clinic",
        depositStatusToken: "opaque-token",
      },
      create,
    );
    expect(url).toBe("https://checkout.stripe.com/test");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        expires_at: holdUntil.getTime() / 1000,
        payment_method_types: ["card"],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "mxn",
              unit_amount: 2_500,
              product_data: { name: "Anticipo de cita" },
            },
          },
        ],
        payment_intent_data: {
          metadata: paidSession.metadata,
          application_fee_amount: 100,
        },
      }),
      {
        stripeAccount: "acct_clinic",
        idempotencyKey: "appointment-deposit:appointment",
      },
    );
  });
});

describe("webhook de Connect", () => {
  it("verifica la firma con el secreto separado antes de leer la base", async () => {
    mocks.env.STRIPE_SECRET_KEY = "sk_test_unit";
    mocks.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_connect";
    mocks.db.$transaction.mockResolvedValue(undefined);
    const body = JSON.stringify(event());
    function request(secret: string) {
      return new Request(
        "https://dopilot.example/api/integrations/stripe/connect/webhook",
        {
          method: "POST",
          headers: {
            "stripe-signature": stripe.webhooks.generateTestHeaderString({
              payload: body,
              secret,
            }),
          },
          body,
        },
      );
    }
    expect((await POST(request("whsec_subscriptions"))).status).toBe(400);
    expect(mocks.db.$transaction).not.toHaveBeenCalled();
    expect((await POST(request("whsec_connect"))).status).toBe(204);
    expect(mocks.db.$transaction).toHaveBeenCalledOnce();
  });

  it("confirma una cita de video pagada sin sede física", async () => {
    const { db, tx } = fixture("VIDEO");
    mocks.availability.mockResolvedValue([
      { available: true, block: { location: null } },
    ]);
    await processConnectWebhook(db, event(), stripe, now);

    expect(mocks.availability).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        modality: "VIDEO",
        excludeAppointmentId: "appointment",
      }),
    );
    expect(tx.appointment.update).toHaveBeenCalledWith({
      where: { id: "appointment" },
      data: {
        status: "CONFIRMED",
        paymentHoldUntil: null,
        refundPending: false,
      },
    });
    expect(mocks.confirmation).toHaveBeenCalledOnce();
  });

  it("registra una sola vez el pago firmado, libera la retención y aplica autoConfirm", async () => {
    const { db, tx } = fixture();
    await processConnectWebhook(db, event(), stripe, now);
    await processConnectWebhook(db, event(), stripe, now);
    expect(tx.appointmentPayment.create).toHaveBeenCalledExactlyOnceWith({
      data: {
        appointmentId: "appointment",
        clinicId: "clinic",
        amountCents: 2_500,
        externalPaymentId: "pi_deposit",
        source: "ONLINE",
        method: "TARJETA",
        paidAt: now,
      },
    });
    expect(tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: "CONFIRMED",
          paymentHoldUntil: null,
          refundPending: false,
        },
      }),
    );
    expect(mocks.confirmation).toHaveBeenCalledOnce();
  });

  it("avisa que recibió la solicitud al liberar la retención sin autoConfirm", async () => {
    const { db, tx } = fixture();
    const appointment = await tx.appointment.findFirst();
    tx.appointment.findFirst.mockResolvedValue({
      ...appointment,
      doctor: { userId: "doctor-user", bookingSettings: null },
    });
    await processConnectWebhook(db, event(), stripe, now);
    await processConnectWebhook(db, event(), stripe, now);
    expect(mocks.received).toHaveBeenCalledOnce();
    expect(mocks.confirmation).not.toHaveBeenCalled();
  });

  it("cancela al expirar sin generar un cobro", async () => {
    const { db, tx } = fixture();
    await processConnectWebhook(
      db,
      event("checkout.session.expired"),
      stripe,
      holdUntil,
    );
    expect(tx.appointment.updateMany).toHaveBeenCalledOnce();
    expect(tx.appointmentPayment.create).not.toHaveBeenCalled();
  });

  it("programa el reembolso cuando un pago tardío llega después de que se ocupó el horario", async () => {
    const { db, tx } = fixture();
    mocks.availability.mockResolvedValue([{ available: false }]);
    expect(
      await processConnectWebhook(
        db,
        event(),
        stripe,
        new Date(holdUntil.getTime() + 1),
      ),
    ).toEqual({
      id: "appointment",
      clinicId: "clinic",
    });
    expect(tx.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: "CANCELLED",
          paymentHoldUntil: null,
          refundPending: true,
        },
      }),
    );
    expect(mocks.reminders).not.toHaveBeenCalled();
  });

  it("distingue un reembolso parcial de la anulación completa", async () => {
    const { db, tx } = fixture();
    const payment = {
      id: "payment",
      appointmentId: "appointment",
      amountCents: 2_500,
      refundedCents: 0,
      voidedAt: null,
    };
    tx.appointmentPayment.findFirst.mockResolvedValue(payment);
    const autoPagingToArray = vi
      .fn()
      .mockResolvedValue([{ amount: 500, status: "succeeded" }]);
    const api = {
      accounts: {},
      refunds: { list: vi.fn(() => ({ autoPagingToArray })) },
    } as unknown as Stripe;
    const charge = {
      id: "ch_1",
      payment_intent: "pi_deposit",
      currency: "mxn",
      amount_refunded: 500,
    };
    await processConnectWebhook(db, event("charge.refunded", charge), api, now);
    expect(tx.appointmentPayment.update).toHaveBeenCalledWith({
      where: { id: "payment" },
      data: { refundedCents: 500 },
    });

    tx.appointmentPayment.findFirst.mockResolvedValue({
      ...payment,
      refundedCents: 500,
    });
    autoPagingToArray.mockResolvedValue([
      { amount: 500, status: "succeeded" },
      { amount: 2_000, status: "succeeded" },
    ]);
    await processConnectWebhook(
      db,
      {
        ...event("charge.refunded", { ...charge, amount_refunded: 2500 }),
        id: "evt_full",
      },
      api,
      now,
    );
    expect(tx.appointmentPayment.update).toHaveBeenLastCalledWith({
      where: { id: "payment" },
      data: {
        refundedCents: 2_500,
        voidedAt: now,
        voidReason: "Reembolso en Stripe",
      },
    });
  });

  it("solicita el reembolso total con la comisión en la cuenta conectada", async () => {
    const { db, tx } = fixture();
    tx.appointment.findFirst.mockResolvedValue({
      depositStripeAccountId: "acct_clinic",
      payments: [
        { id: "payment", externalPaymentId: "pi_deposit", refundedCents: 0 },
      ],
    });
    const create = vi.fn().mockResolvedValue({ status: "succeeded" });
    const api = {
      paymentIntents: {
        retrieve: vi.fn().mockResolvedValue({ application_fee_amount: 100 }),
      },
      refunds: { create },
    } as unknown as Stripe;
    await requestDepositRefund(
      db,
      { id: "appointment", clinicId: "clinic" },
      api,
    );
    expect(create).toHaveBeenCalledWith(
      { payment_intent: "pi_deposit", refund_application_fee: true },
      {
        stripeAccount: "acct_clinic",
        idempotencyKey: "appointment-refund:payment:0",
      },
    );
  });
});
