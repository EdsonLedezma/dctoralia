import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { env } from "~/env";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { sessionPatientUserId } from "~/server/domain/booking/booking-patient";
import { bookableDoctorScope } from "~/server/domain/patients/relationship";
import { validDeposit } from "~/server/domain/payments/deposit";
import {
  connectConfigured,
  onlineDepositQuote,
} from "~/server/integrations/stripe/connect-checkout";
import { accountStatus } from "~/server/integrations/stripe/connect-webhook";
import { stripeClient } from "~/server/integrations/stripe/stripe-client";

const manageConnect = protectedProcedure.use(async ({ ctx, next }) => {
  const workspace = await ctx.getWorkspace();
  if (!workspace || !["OWNER", "ADMIN"].includes(workspace.membershipRole))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Se requiere permiso para administrar el consultorio.",
    });
  return next({ ctx: { clinicId: workspace.clinicId } });
});

function requireConnect() {
  if (!connectConfigured())
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Stripe Connect todavía no está configurado.",
    });
}

async function withStripe<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "Stripe no está disponible. Intenta de nuevo.",
    });
  }
}

export const stripeConnectRouter = createTRPCRouter({
  status: manageConnect.query(async ({ ctx }) => {
    if (!connectConfigured()) return null;
    const account = await ctx.db.clinicPaymentAccount.findUnique({
      where: { clinicId: ctx.clinicId },
      select: {
        chargesEnabled: true,
        payoutsEnabled: true,
        detailsSubmitted: true,
      },
    });
    const services = account?.chargesEnabled
      ? await ctx.db.service.findMany({
          where: {
            clinicId: ctx.clinicId,
            doctor: { clinicId: ctx.clinicId },
            isActive: true,
          },
          select: {
            id: true,
            name: true,
            priceCents: true,
            depositMode: true,
            depositValue: true,
            depositRequired: true,
            doctor: { select: { user: { select: { name: true } } } },
          },
          orderBy: [{ name: "asc" }, { id: "asc" }],
        })
      : [];
    return { account, services };
  }),

  onboard: manageConnect.mutation(async ({ ctx }) => {
    requireConnect();
    const stripe = stripeClient();
    let account = await ctx.db.clinicPaymentAccount.findUnique({
      where: { clinicId: ctx.clinicId },
    });
    if (!account) {
      const created = await withStripe(() =>
        stripe.accounts.create(
          {
            country: "MX",
            controller: {
              stripe_dashboard: { type: "express" },
              requirement_collection: "stripe",
              losses: { payments: "application" },
              fees: { payer: "application" },
            },
            capabilities: {
              card_payments: { requested: true },
              transfers: { requested: true },
            },
          },
          { idempotencyKey: `clinic-connect:${ctx.clinicId}` },
        ),
      );
      account = await ctx.db.clinicPaymentAccount.upsert({
        where: { clinicId: ctx.clinicId },
        create: {
          clinicId: ctx.clinicId,
          stripeAccountId: created.id,
          ...accountStatus(created),
        },
        update: {},
      });
    }
    const returnUrl = new URL("/dashboard/workspace", env.APP_URL);
    const refreshUrl = new URL(returnUrl);
    returnUrl.searchParams.set("stripeConnect", "return");
    refreshUrl.searchParams.set("stripeConnect", "refresh");
    const link = await withStripe(() =>
      stripe.accountLinks.create({
        account: account.stripeAccountId,
        type: "account_onboarding",
        return_url: returnUrl.toString(),
        refresh_url: refreshUrl.toString(),
      }),
    );
    return { url: link.url };
  }),

  refresh: manageConnect.mutation(async ({ ctx }) => {
    requireConnect();
    const account = await ctx.db.clinicPaymentAccount.findUniqueOrThrow({
      where: { clinicId: ctx.clinicId },
    });
    const current = await withStripe(() =>
      stripeClient().accounts.retrieve(account.stripeAccountId),
    );
    await ctx.db.clinicPaymentAccount.update({
      where: { clinicId: ctx.clinicId },
      data: accountStatus(current),
    });
  }),

  dashboard: manageConnect.mutation(async ({ ctx }) => {
    requireConnect();
    const account = await ctx.db.clinicPaymentAccount.findUnique({
      where: { clinicId: ctx.clinicId },
    });
    if (!account?.detailsSubmitted)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Completa el registro de Stripe.",
      });
    const link = await withStripe(() =>
      stripeClient().accounts.createLoginLink(account.stripeAccountId),
    );
    return { url: link.url };
  }),

  saveDeposit: manageConnect
    .input(
      z.object({
        serviceId: z.string().cuid(),
        mode: z.enum(["DISABLED", "FIXED", "PERCENTAGE"]),
        value: z.number().int().min(0).max(99_999_999),
        required: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      requireConnect();
      await ctx.db.$transaction(
        async (tx) => {
          const service = await tx.service.findFirst({
            where: {
              id: input.serviceId,
              clinicId: ctx.clinicId,
              isActive: true,
              doctor: { clinicId: ctx.clinicId },
              clinic: { paymentAccount: { chargesEnabled: true } },
            },
            select: { id: true, priceCents: true },
          });
          if (!service)
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "El servicio o la cuenta de cobro no está disponible.",
            });
          if (!validDeposit(service.priceCents, input.mode, input.value))
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "El anticipo debe ser de al menos $10 MXN y no exceder el precio del servicio.",
            });
          await tx.service.update({
            where: {
              id: service.id,
              clinicId: ctx.clinicId,
              priceCents: service.priceCents,
            },
            data: {
              depositMode: input.mode,
              depositValue: input.mode === "DISABLED" ? 0 : input.value,
              depositRequired: input.mode !== "DISABLED" && input.required,
            },
          });
        },
        { isolationLevel: "Serializable" },
      );
    }),

  quote: publicProcedure
    .input(
      z.object({
        doctorId: z.string().cuid(),
        serviceId: z.string().cuid(),
      }),
    )
    .query(async ({ ctx, input }) => {
      if (!connectConfigured()) return null;
      const doctor = await ctx.db.doctor.findFirst({
        where: {
          id: input.doctorId,
          ...bookableDoctorScope(sessionPatientUserId(ctx.session)),
        },
        select: { clinicId: true },
      });
      if (!doctor?.clinicId) return null;
      const quote = await onlineDepositQuote(ctx.db, {
        id: input.serviceId,
        doctorId: input.doctorId,
        clinicId: doctor.clinicId,
      });
      if (!quote) return null;
      return {
        amountCents: quote.amountCents,
        remainingCents: quote.remainingCents,
        required: quote.required,
      };
    }),

  bookingStatus: publicProcedure
    .input(
      z.object({
        token: z.string().uuid(),
        doctorId: z.string().cuid(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const appointment = await ctx.db.appointment.findUnique({
        where: { depositStatusToken: input.token, doctorId: input.doctorId },
        select: {
          status: true,
          paymentHoldUntil: true,
          refundPending: true,
          payments: { where: { source: "ONLINE" }, select: { voidedAt: true } },
        },
      });
      if (!appointment) return null;
      if (appointment.refundPending) return "REFUND_PENDING" as const;
      if (
        appointment.status === "CANCELLED" ||
        (appointment.paymentHoldUntil &&
          appointment.paymentHoldUntil <= new Date())
      )
        return "CANCELLED" as const;
      if (appointment.paymentHoldUntil) return "AWAITING_PAYMENT" as const;
      if (appointment.payments.some(({ voidedAt }) => !voidedAt))
        return appointment.status === "CONFIRMED"
          ? ("CONFIRMED" as const)
          : ("PAID" as const);
      return "CANCELLED" as const;
    }),
});
