import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { googleCalendarConfig } from "~/server/domain/google-calendar/config";
import {
  calendarAccessToken,
  CalendarLeaseBusy,
  connectionWhere,
  disconnectCalendar,
  needsReauthorization,
  ownedCalendarDoctor,
  saveCalendarPreferences,
  withCalendarLease,
} from "~/server/domain/google-calendar/connection";
import {
  googleClient,
  GoogleCalendarError,
} from "~/server/domain/google-calendar/google-client";

const scoped = protectedProcedure.use(async ({ ctx, next }) => {
  const config = googleCalendarConfig();
  if (!config) throw new TRPCError({ code: "NOT_FOUND" });
  const doctor = await ownedCalendarDoctor(
    ctx.db,
    ctx.session.user,
    await ctx.getWorkspace(),
  );
  if (!doctor?.clinicId) throw new TRPCError({ code: "FORBIDDEN" });
  return next({
    ctx: {
      ...ctx,
      config,
      doctorId: doctor.id,
      doctorClinicId: doctor.clinicId,
      google: googleClient(config, fetch, AbortSignal.timeout(20_000)),
    },
  });
});

function calendarError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  if (error instanceof CalendarLeaseBusy)
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "El calendario está ocupado. Vuelve a intentarlo en unos segundos.",
    });
  if (error instanceof GoogleCalendarError && error.reauthorize)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Vuelve a autorizar Google Calendar.",
    });
  throw new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message:
      "No se pudo completar la operación con Google Calendar. Vuelve a intentarlo.",
  });
}

const calendarId = z.string().min(1).max(1024);

export const googleCalendarRouter = createTRPCRouter({
  status: protectedProcedure.query(async ({ ctx }) => {
    if (!googleCalendarConfig()) return null;
    const doctor = await ownedCalendarDoctor(
      ctx.db,
      ctx.session.user,
      await ctx.getWorkspace(),
    );
    if (!doctor?.clinicId) return null;
    const connection = await ctx.db.googleCalendarConnection.findUnique({
      where: connectionWhere(doctor.id, doctor.clinicId),
      select: {
        email: true,
        expiresAt: true,
        reauthAt: true,
        lastSyncedAt: true,
        syncFailures: true,
        jobs: {
          where: { attempts: { gt: 0 } },
          select: { attempts: true },
          take: 1,
        },
        destinationId: true,
        calendars: {
          select: { calendarId: true },
          orderBy: { calendarId: "asc" },
        },
      },
    });
    if (!connection) return { connection: null };
    return {
      connection: {
        email: connection.email,
        lastSyncedAt: connection.lastSyncedAt,
        hasSyncError: connection.syncFailures > 0 || connection.jobs.length > 0,
        reauthorize: needsReauthorization(connection),
        destinationId: connection.destinationId,
        sourceIds: connection.calendars.map(({ calendarId }) => calendarId),
      },
    };
  }),
  calendars: scoped.query(async ({ ctx }) => {
    try {
      return await withCalendarLease(
        ctx.db,
        ctx.doctorId,
        ctx.doctorClinicId,
        async (connection) => {
          const token = await calendarAccessToken(
            ctx.db,
            ctx.config,
            ctx.google,
            connection,
          );
          return ctx.google.calendars(token);
        },
      );
    } catch (error) {
      calendarError(error);
    }
  }),
  save: scoped
    .input(
      z.object({
        destinationId: calendarId.nullable(),
        sourceIds: z.array(calendarId).max(10),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        await withCalendarLease(
          ctx.db,
          ctx.doctorId,
          ctx.doctorClinicId,
          async (connection) => {
            const token = await calendarAccessToken(
              ctx.db,
              ctx.config,
              ctx.google,
              connection,
            );
            const list = await ctx.google.calendars(token);
            if (
              (input.destinationId &&
                !list.some(
                  (calendar) =>
                    calendar.writable && calendar.id === input.destinationId,
                )) ||
              input.sourceIds.some(
                (id) => !list.some((calendar) => calendar.id === id),
              )
            )
              throw new TRPCError({
                code: "BAD_REQUEST",
                message:
                  "Revisa los permisos de los calendarios seleccionados.",
              });
            await saveCalendarPreferences(
              ctx.db,
              connection,
              input.destinationId,
              [...new Set(input.sourceIds)],
            );
          },
        );
      } catch (error) {
        calendarError(error);
      }
    }),
  disconnect: scoped.mutation(async ({ ctx }) => {
    try {
      await withCalendarLease(
        ctx.db,
        ctx.doctorId,
        ctx.doctorClinicId,
        (connection) =>
          disconnectCalendar(ctx.db, ctx.config, ctx.google, connection),
      );
    } catch (error) {
      calendarError(error);
    }
  }),
});
