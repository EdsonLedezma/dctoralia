import { z } from "zod";
import { staffWorkspace } from "./guest-booking";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { patientScopeForActor } from "~/server/domain/authorization/access-policy";
import {
  clinicBoundary,
  clinicToday,
  resolveTimeZone,
  shiftDay,
} from "~/server/domain/availability/clinic-time";
import {
  accountBookingPatient,
  isDoctorsPatient,
  sessionPatientUserId,
} from "~/server/domain/booking/booking-patient";
import { bookableDoctorScope } from "~/server/domain/patients/relationship";
import { waitlistPreferences } from "~/server/domain/waitlist/preferences";
import {
  acceptWaitlistOffer,
  cancelOfferMessage,
  offerScope,
  waitlistServiceScope,
  waitlistTransaction,
} from "~/server/domain/waitlist/offers";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";

const reference = z.union([
  z.object({ id: z.string().cuid() }),
  z.object({ token: z.string().regex(/^[\w-]{43}$/) }),
]);
const noAccess = () =>
  trpcFailure(
    "FORBIDDEN",
    "No tienes permiso para operar esta lista de espera.",
    403,
  );

export const waitlistRouter = createTRPCRouter({
  join: protectedProcedure
    .input(
      z.object({
        doctorId: z.string().cuid(),
        patientId: z.string().cuid().optional(),
        serviceId: z.string().cuid().optional(),
        preferences: waitlistPreferences,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const user = ctx.session.user;
      const patientJoining = user.role === "PATIENT";
      const patientUserId = sessionPatientUserId(ctx.session);
      const workspace = patientJoining
        ? null
        : await staffWorkspace(ctx, input.doctorId).catch(() => null);
      if (!patientJoining && (!workspace || !input.patientId))
        return noAccess();
      const result = await waitlistTransaction(ctx.db, async (tx) => {
        const doctor = await tx.doctor.findFirst({
          where: {
            id: input.doctorId,
            ...(workspace
              ? { clinicId: workspace.clinicId }
              : bookableDoctorScope(patientUserId)),
          },
          select: {
            clinic: { select: { id: true, timezone: true } },
            bookingSettings: { select: { publicBookingEnabled: true } },
          },
        });
        if (
          !doctor?.clinic ||
          (patientJoining &&
            doctor.bookingSettings?.publicBookingEnabled === false &&
            !(await isDoctorsPatient(tx, input.doctorId, patientUserId)))
        )
          return trpcFailure(
            "DOCTOR_UNAVAILABLE",
            "Este médico no recibe solicitudes de lista de espera.",
            404,
          );
        const clinicId = doctor.clinic.id;
        const patient = patientJoining
          ? await accountBookingPatient(tx, user.id, {
              doctorId: input.doctorId,
              clinicId,
            })
          : await tx.patient.findFirst({
              where: {
                id: input.patientId,
                OR: [
                  {
                    clinicMemberships: { some: { clinicId, status: "ACTIVE" } },
                  },
                  { clinicId, clinicMemberships: { none: { clinicId } } },
                  {
                    appointments: { some: { clinicId } },
                    clinicMemberships: { none: { clinicId } },
                  },
                ],
              },
              select: { id: true },
            });
        if (!patient)
          return trpcFailure(
            "PATIENT_NOT_FOUND",
            "No encontramos al paciente en el consultorio.",
            404,
          );
        const service = await tx.service.findFirst({
          where: {
            ...waitlistServiceScope(input.doctorId, clinicId),
            id: input.serviceId,
          },
          select: { id: true },
        });
        if (!service)
          return trpcFailure(
            "SERVICE_UNAVAILABLE",
            "El servicio no está disponible.",
            400,
          );
        const now = new Date();
        const timezone = resolveTimeZone(doctor.clinic.timezone);
        const today = clinicToday(now, timezone);
        const preferences = input.preferences;
        const end = shiftDay(new Date(preferences.endDate), 1)
          .toISOString()
          .slice(0, 10);
        const validUntil = clinicBoundary(end, 0, timezone);
        if (
          !validUntil ||
          preferences.startDate < today ||
          preferences.endDate >
            shiftDay(new Date(today), 90).toISOString().slice(0, 10)
        )
          return trpcFailure(
            "INVALID_DATES",
            "Elige fechas dentro de los próximos 90 días.",
            400,
          );
        const scope = {
          clinicId,
          doctorId: input.doctorId,
          patientId: patient.id,
        };
        const existing = await tx.waitlistEntry.findFirst({
          where: {
            ...scope,
            status: { in: ["ACTIVE", "OFFERED"] },
            validUntil: { gt: now },
          },
          select: { id: true },
        });
        if (existing)
          return trpcFailure(
            "ALREADY_WAITING",
            "El paciente ya está en la lista de este médico.",
            409,
          );
        const entry = await tx.waitlistEntry.create({
          data: {
            ...scope,
            serviceId: input.serviceId,
            validUntil,
            startDate: new Date(preferences.startDate),
            endDate: new Date(preferences.endDate),
            windows: preferences.windows,
            channel: preferences.channel,
          },
          select: { id: true },
        });
        return trpcSuccess(
          entry,
          "Solicitud agregada a la lista de espera.",
          201,
        );
      });
      return result;
    }),

  mine: protectedProcedure.query(async ({ ctx }) => {
    const user = ctx.session.user;
    if (user.role !== "PATIENT") return noAccess();
    return trpcSuccess(
      await ctx.db.waitlistEntry.findMany({
        where: { patient: patientScopeForActor(user) },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 100,
        select: {
          id: true,
          status: true,
          validUntil: true,
          startDate: true,
          endDate: true,
          channel: true,
          clinic: { select: { name: true, timezone: true } },
          doctor: { select: { user: { select: { name: true } } } },
          service: { select: { name: true } },
          offers: {
            where: { status: { in: ["PENDING", "BOOKED"] } },
            take: 1,
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              date: true,
              time: true,
              status: true,
              expiresAt: true,
              appointmentId: true,
            },
          },
        },
      }),
      "Lista de espera",
    );
  }),

  byToken: protectedProcedure
    .input(z.object({ token: z.string().regex(/^[\w-]{43}$/) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.session.user.role !== "PATIENT") return noAccess();
      const offer = await ctx.db.waitlistOffer.findFirst({
        where: offerScope(input, ctx.session.user.id),
        select: {
          date: true,
          time: true,
          status: true,
          expiresAt: true,
          appointmentId: true,
          entry: {
            select: {
              clinic: { select: { name: true, timezone: true } },
              status: true,
            },
          },
        },
      });
      if (!offer)
        return trpcFailure(
          "NOT_FOUND",
          "No encontramos esta oferta en tu cuenta.",
          404,
        );
      return trpcSuccess(
        { ...offer, asOf: new Date() },
        "Oferta de lista de espera",
      );
    }),

  accept: protectedProcedure
    .input(reference)
    .mutation(async ({ ctx, input }) => {
      if (ctx.session.user.role !== "PATIENT") return noAccess();
      const result = await acceptWaitlistOffer(
        ctx.db,
        input,
        ctx.session.user.id,
      );
      switch (result.status) {
        case "BOOKED":
          return trpcSuccess(
            { id: result.appointmentId },
            "Solicitud de cita registrada.",
          );
        case "NOT_FOUND":
          return trpcFailure(
            "NOT_FOUND",
            "No encontramos esta oferta en tu cuenta.",
            404,
          );
        case "EXPIRED":
          return trpcFailure("OFFER_EXPIRED", "La oferta ya venció.", 409);
        case "UNAVAILABLE":
          return trpcFailure(
            "SLOT_UNAVAILABLE",
            "El horario ya no está disponible.",
            409,
          );
      }
    }),

  leave: protectedProcedure
    .input(z.object({ id: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.session.user.role !== "PATIENT") return noAccess();
      return waitlistTransaction(ctx.db, async (tx) => {
        const entry = await tx.waitlistEntry.findFirst({
          where: {
            id: input.id,
            patient: patientScopeForActor(ctx.session.user),
            status: { in: ["ACTIVE", "OFFERED"] },
          },
          select: {
            id: true,
            offers: {
              where: { status: "PENDING" },
              select: { id: true, releaseId: true },
            },
          },
        });
        if (!entry)
          return trpcFailure("NOT_FOUND", "La solicitud ya se cerró.", 404);
        await tx.waitlistEntry.update({
          where: { id: entry.id },
          data: { status: "CANCELLED" },
        });
        for (const offer of entry.offers) {
          await tx.waitlistOffer.update({
            where: { id: offer.id },
            data: { status: "EXPIRED" },
          });
          await cancelOfferMessage(tx, offer.id);
          await tx.waitlistRelease.update({
            where: { id: offer.releaseId },
            data: { readyAt: new Date() },
          });
        }
        return trpcSuccess(entry.id, "Saliste de la lista de espera.");
      });
    }),
});
