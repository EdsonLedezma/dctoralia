import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { reportDoctorScope } from "~/server/domain/authorization/access-policy";
import {
  clinicToday,
  resolveTimeZone,
} from "~/server/domain/availability/clinic-time";
import { reportBounds } from "~/server/domain/reports/metrics";
import { clinicReport } from "~/server/domain/reports/reports";
import { waitlistDate } from "~/server/domain/waitlist/preferences";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";

const forbidden = () =>
  trpcFailure(
    "FORBIDDEN",
    "Tu rol no tiene acceso a los reportes de este consultorio.",
    403,
  );

export const reportsRouter = createTRPCRouter({
  context: protectedProcedure.query(async ({ ctx }) => {
    const workspace = await ctx.getWorkspace();
    const scope = reportDoctorScope(ctx.session.user, workspace);
    if (!workspace || !scope) return forbidden();
    const [doctors, locations] = await Promise.all([
      ctx.db.doctor.findMany({
        where: scope,
        select: { id: true, user: { select: { name: true } } },
        orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
      }),
      ctx.db.clinicLocation.findMany({
        where: { clinicId: workspace.clinicId },
        select: { id: true, name: true, isActive: true },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
      }),
    ]);
    const timezone = resolveTimeZone(workspace.clinic.timezone);
    return trpcSuccess(
      {
        doctors,
        locations,
        timezone,
        clinicId: workspace.clinicId,
        today: clinicToday(new Date(), timezone),
      },
      "Filtros de reportes",
    );
  }),

  summary: protectedProcedure
    .input(
      z.object({
        clinicId: z.string().cuid(),
        startDate: waitlistDate,
        endDate: waitlistDate,
        doctorId: z.string().cuid().optional(),
        locationId: z.string().cuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const workspace = await ctx.getWorkspace();
      const scope = reportDoctorScope(ctx.session.user, workspace);
      if (!workspace || workspace.clinicId !== input.clinicId || !scope)
        return forbidden();
      const timezone = resolveTimeZone(workspace.clinic.timezone);
      const bounds = reportBounds(input.startDate, input.endDate, timezone);
      if (!bounds)
        return trpcFailure(
          "INVALID_DATES",
          "Elige un periodo de hasta 366 días.",
          400,
        );

      return ctx.db.$transaction(
        async (tx) => {
          const [doctors, location] = await Promise.all([
            tx.doctor.findMany({
              where: { ...scope, id: input.doctorId },
              select: { id: true },
            }),
            input.locationId
              ? tx.clinicLocation.findFirst({
                  where: { clinicId: workspace.clinicId, id: input.locationId },
                  select: { id: true },
                })
              : null,
          ]);
          if (
            (input.doctorId && !doctors.length) ||
            (input.locationId && !location)
          )
            return forbidden();
          return trpcSuccess(
            await clinicReport(
              tx,
              {
                clinicId: workspace.clinicId,
                doctorIds: doctors.map((doctor) => doctor.id),
                locationId: location?.id,
              },
              bounds,
              timezone,
            ),
            "Reporte del consultorio",
          );
        },
        { isolationLevel: "RepeatableRead" },
      );
    }),
});
