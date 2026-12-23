import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { paymentClinicScope } from "~/server/domain/authorization/access-policy";
import {
  cashCutBounds,
  clinicDateKey,
  parseDateKey,
  totalsByMethod,
} from "~/server/domain/payments/cash-cut";
import {
  maxPaymentCents,
  paymentMethods,
  paymentSummary,
} from "~/server/domain/payments/payment-status";
import { resolveTimeZone } from "~/server/domain/messaging/appointment-reminders";

const paymentProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const workspace = await ctx.getWorkspace();
  const clinic = paymentClinicScope(ctx.session.user, workspace);
  if (!workspace || !clinic) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Selecciona un consultorio donde tengas acceso a caja.",
    });
  }
  return next({
    ctx: { clinic, timeZone: resolveTimeZone(workspace.clinic.timezone) },
  });
});

const id = z.string().min(1).max(100);
const date = z.string().transform((value, context) => {
  const parsed = parseDateKey(value);
  if (parsed) return parsed;
  context.addIssue({ code: "custom", message: "Selecciona una fecha válida." });
  return z.NEVER;
});

const patientName = { select: { user: { select: { name: true } } } } as const;
const missingAppointment = () =>
  new TRPCError({
    code: "NOT_FOUND",
    message: "Cita no encontrada en el consultorio.",
  });

export const paymentsRouter = createTRPCRouter({
  forDay: paymentProcedure
    .input(z.object({ date }))
    .query(async ({ input, ctx }) => {
      const { appointments } = cashCutBounds(input.date, ctx.timeZone);
      const entries = await ctx.db.appointment.findMany({
        where: { ...ctx.clinic, date: appointments },
        select: {
          id: true,
          service: { select: { priceCents: true } },
          payments: {
            where: { voidedAt: null },
            select: { amountCents: true },
          },
        },
      });
      return entries.map(({ id, service, payments }) => ({
        id,
        ...paymentSummary(service.priceCents, payments),
      }));
    }),

  record: paymentProcedure
    .input(
      z.object({
        paymentId: z.string().uuid(),
        appointmentId: id,
        amountCents: z.number().int().positive().max(maxPaymentCents),
        method: z.enum(paymentMethods),
        reference: z.string().trim().max(160).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const reference = input.reference || null;
      return ctx.db.$transaction(async (tx) => {
        const appointment = await tx.appointment.findFirst({
          where: { id: input.appointmentId, ...ctx.clinic },
          select: { id: true },
        });
        if (!appointment) throw missingAppointment();

        await tx.appointmentPayment.createMany({
          data: {
            id: input.paymentId,
            ...ctx.clinic,
            appointmentId: appointment.id,
            amountCents: input.amountCents,
            reference,
            method: input.method,
            recordedByUserId: ctx.session.user.id,
          },
          skipDuplicates: true,
        });
        const payment = await tx.appointmentPayment.findFirst({
          where: {
            id: input.paymentId,
            ...ctx.clinic,
            appointmentId: appointment.id,
            amountCents: input.amountCents,
            reference,
            method: input.method,
            recordedByUserId: ctx.session.user.id,
          },
          select: { id: true },
        });
        if (!payment) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Ya existe un cobro con ese identificador.",
          });
        }
        return payment;
      });
    }),

  void: paymentProcedure
    .input(
      z.object({ paymentId: id, reason: z.string().trim().min(1).max(500) }),
    )
    .mutation(async ({ input, ctx }) => {
      const result = await ctx.db.appointmentPayment.updateMany({
        where: { id: input.paymentId, ...ctx.clinic, voidedAt: null },
        data: {
          voidedAt: new Date(),
          voidReason: input.reason,
          voidedByUserId: ctx.session.user.id,
        },
      });
      if (!result.count) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "El cobro no está disponible para anular.",
        });
      }
      return { id: input.paymentId };
    }),

  cashCut: paymentProcedure
    .input(z.object({ date: date.optional() }))
    .query(async ({ input, ctx }) => {
      const today = clinicDateKey(new Date(), ctx.timeZone);
      const selectedDay = input.date ?? new Date(`${today}T00:00:00Z`);
      const bounds = cashCutBounds(selectedDay, ctx.timeZone);
      const [payments, unpaid, month] = await ctx.db.$transaction(
        [
          ctx.db.appointmentPayment.findMany({
            where: { ...ctx.clinic, paidAt: bounds.payments },
            orderBy: [{ paidAt: "desc" }, { id: "desc" }],
            select: {
              id: true,
              amountCents: true,
              currency: true,
              method: true,
              reference: true,
              paidAt: true,
              voidedAt: true,
              voidReason: true,
              appointment: { select: { id: true, patient: patientName } },
            },
          }),
          ctx.db.appointment.findMany({
            where: {
              ...ctx.clinic,
              date: bounds.appointments,
              status: "COMPLETED",
              service: { priceCents: { gt: 0 } },
              payments: { none: { voidedAt: null } },
            },
            orderBy: { time: "asc" },
            select: {
              id: true,
              time: true,
              patient: patientName,
              service: { select: { name: true, priceCents: true } },
            },
          }),
          ctx.db.appointmentPayment.groupBy({
            by: ["method"],
            orderBy: { method: "asc" },
            where: { ...ctx.clinic, paidAt: bounds.month, voidedAt: null },
            _sum: { amountCents: true },
          }),
        ],
        { isolationLevel: "RepeatableRead" },
      );

      return {
        date: selectedDay.toISOString().slice(0, 10),
        today,
        timeZone: ctx.timeZone,
        payments,
        unpaid,
        dayTotals: totalsByMethod(
          payments.filter((payment) => !payment.voidedAt),
        ),
        monthTotals: totalsByMethod(
          month.map(({ method, _sum }) => ({
            method,
            amountCents: _sum?.amountCents ?? 0,
          })),
        ),
      };
    }),
});
