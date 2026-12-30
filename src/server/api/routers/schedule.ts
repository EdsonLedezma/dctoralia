import { offeredModalities } from "~/server/domain/telemedicine/modality";
import { enqueueWaitlistRelease } from "~/server/domain/waitlist/releases";
import { Prisma, ScheduleExceptionReason } from "@prisma/client";
import { z } from "zod";

import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { timeToMinutes } from "~/server/domain/appointments/appointment-time";
import {
  appointmentInterval,
  intersects,
} from "~/server/domain/availability/availability";
import {
  bookingDeadline,
  calendarDay,
  clinicBoundary,
  clinicInstant,
  clinicToday,
  localDate,
  resolveTimeZone,
  shiftDay,
} from "~/server/domain/availability/clinic-time";
import { getDoctorAvailability } from "~/server/domain/availability/doctor-availability";
import { doctorOwnedScheduleScope } from "~/server/domain/authorization/access-policy";
import { GuestBookingError } from "~/server/domain/booking/guest-booking";
import { sessionPatientUserId } from "~/server/domain/booking/booking-patient";
import { bookableDoctorScope } from "~/server/domain/patients/relationship";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";
import { staffWorkspace } from "./guest-booking";

const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const scheduleIdSchema = z.object({ id: z.string().min(1) });
const dateSchema = z
  .string()
  .refine((date) => localDate(date) !== null, "Fecha inválida");
const exceptionSchema = z
  .object({
    startDate: dateSchema,
    endDate: dateSchema,
    reason: z.nativeEnum(ScheduleExceptionReason),
    note: z.string().trim().max(500).optional(),
  })
  .and(
    z.discriminatedUnion("allDay", [
      z.object({ allDay: z.literal(true) }),
      z.object({
        allDay: z.literal(false),
        startTime: timeSchema,
        endTime: timeSchema,
      }),
    ]),
  );

async function ownedClinicDoctor(db: Prisma.TransactionClient, actor: Actor) {
  if (!doctorOwnedScheduleScope(actor)) return null;
  const doctor = await db.doctor.findUnique({
    where: { userId: actor.id },
    select: { id: true, clinic: { select: { id: true, timezone: true } } },
  });
  return doctor?.clinic ? { id: doctor.id, clinic: doctor.clinic } : null;
}

function scheduleWriteFailure(error: unknown, message: string) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  ) {
    return trpcFailure(
      "CONCURRENT_CHANGE",
      "La agenda cambió. Intenta de nuevo.",
      409,
    );
  }
  return trpcFailure("INTERNAL_ERROR", message, 500);
}

function overlapError() {
  return trpcFailure(
    "SCHEDULE_OVERLAP",
    "Este bloque se traslapa con otro horario del mismo día.",
    409,
  );
}

async function hasOverlappingBlock(
  db: Prisma.TransactionClient,
  block: {
    doctorId: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    id?: string;
  },
) {
  return Boolean(
    await db.schedule.findFirst({
      where: {
        doctorId: block.doctorId,
        dayOfWeek: block.dayOfWeek,
        id: block.id ? { not: block.id } : undefined,
        startTime: { lt: block.endTime },
        endTime: { gt: block.startTime },
      },
      select: { id: true },
    }),
  );
}

const serializable = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
};

type Actor = {
  id: string;
  role: "DOCTOR" | "PATIENT" | "ADMIN";
  receptionist?: boolean;
};

function manageableScheduleWhere(
  actor: Actor,
  id: string,
): Prisma.ScheduleWhereInput | null {
  if (actor.role === "ADMIN") {
    return { id };
  }

  const ownershipScope = doctorOwnedScheduleScope(actor);
  return ownershipScope ? { id, ...ownershipScope } : null;
}

function isValidScheduleWindow(startTime: string, endTime: string): boolean {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  return start !== null && end !== null && start < end;
}

export const useSchedule = createTRPCRouter({
  publicGetByDoctor: publicProcedure
    .input(z.object({ doctorId: z.string().min(1) }))
    .query(async ({ input, ctx }) => {
      try {
        const schedules = await ctx.db.schedule.findMany({
          where: {
            doctorId: input.doctorId,
            isActive: true,
            doctor: { licenseVerificationStatus: "VERIFIED" },
          },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
          select: {
            id: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
            isActive: true,
          },
        });

        return trpcSuccess(schedules, "Horarios obtenidos correctamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "No fue posible obtener los horarios",
          500,
        );
      }
    }),

  create: protectedProcedure
    .input(
      z.object({
        doctorId: z.string().optional(),
        dayOfWeek: z.number().int().min(0).max(6),
        startTime: timeSchema,
        endTime: timeSchema,
        locationId: z.string().cuid().nullish(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      if (!doctorOwnedScheduleScope(ctx.session.user)) {
        return trpcFailure(
          "FORBIDDEN",
          "Sólo los doctores pueden administrar horarios",
          403,
        );
      }

      if (!isValidScheduleWindow(input.startTime, input.endTime)) {
        return trpcFailure(
          "INVALID_SCHEDULE",
          "La hora de término debe ser posterior a la hora de inicio",
          400,
        );
      }

      try {
        return await ctx.db.$transaction(async (tx) => {
          const doctor = await tx.doctor.findUnique({
            where: { userId: ctx.session.user.id },
            select: { id: true, clinicId: true },
          });
          if (!doctor)
            return trpcFailure(
              "DOCTOR_PROFILE_NOT_FOUND",
              "No se encontró el perfil del doctor",
              404,
            );
          if (
            input.locationId &&
            !(await tx.clinicLocation.findFirst({
              where: {
                id: input.locationId,
                clinicId: doctor.clinicId ?? "",
                isActive: true,
              },
              select: { id: true },
            }))
          )
            return trpcFailure(
              "INVALID_LOCATION",
              "Selecciona un consultorio activo de tu clínica.",
              400,
            );

          const block = {
            doctorId: doctor.id,
            clinicId: doctor.clinicId,
            locationId: input.locationId,
            dayOfWeek: input.dayOfWeek,
            startTime: input.startTime,
            endTime: input.endTime,
          };
          if (await hasOverlappingBlock(tx, block)) return overlapError();
          const schedule = await tx.schedule.create({ data: block });
          return trpcSuccess(schedule, "Horario creado correctamente", 201);
        }, serializable);
      } catch (error) {
        return scheduleWriteFailure(error, "No fue posible crear el horario");
      }
    }),

  getMine: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.session.user.role !== "DOCTOR") {
      return trpcFailure(
        "FORBIDDEN",
        "Sólo los doctores pueden administrar horarios",
        403,
      );
    }

    try {
      const doctor = await ctx.db.doctor.findUnique({
        where: { userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!doctor) {
        return trpcFailure(
          "DOCTOR_PROFILE_NOT_FOUND",
          "No se encontró el perfil del doctor",
          404,
        );
      }

      const schedules = await ctx.db.schedule.findMany({
        where: { doctorId: doctor.id },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      });

      return trpcSuccess(schedules, "Horarios obtenidos correctamente");
    } catch {
      return trpcFailure(
        "INTERNAL_ERROR",
        "No fue posible obtener los horarios",
        500,
      );
    }
  }),

  getByDoctor: protectedProcedure
    .input(z.object({ doctorId: z.string().min(1) }))
    .query(async ({ input, ctx }) => {
      if (ctx.session.user.role === "PATIENT") {
        return trpcFailure(
          "FORBIDDEN",
          "No tienes acceso a la administración de horarios",
          403,
        );
      }

      try {
        const doctor =
          ctx.session.user.role === "ADMIN"
            ? await ctx.db.doctor.findUnique({
                where: { id: input.doctorId },
                select: { id: true },
              })
            : await ctx.db.doctor.findUnique({
                where: { userId: ctx.session.user.id },
                select: { id: true },
              });

        if (!doctor || doctor.id !== input.doctorId) {
          return trpcFailure(
            "FORBIDDEN",
            "No tienes acceso a los horarios de este doctor",
            403,
          );
        }

        const schedules = await ctx.db.schedule.findMany({
          where: { doctorId: doctor.id },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        });

        return trpcSuccess(schedules, "Horarios obtenidos correctamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "No fue posible obtener los horarios",
          500,
        );
      }
    }),

  update: protectedProcedure
    .input(
      scheduleIdSchema.extend({
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        startTime: timeSchema,
        endTime: timeSchema,
        locationId: z.string().cuid().nullish(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const where = manageableScheduleWhere(ctx.session.user, input.id);
      if (!where) {
        return trpcFailure("FORBIDDEN", "No tienes acceso a este horario", 403);
      }

      if (!isValidScheduleWindow(input.startTime, input.endTime)) {
        return trpcFailure(
          "INVALID_SCHEDULE",
          "La hora de término debe ser posterior a la hora de inicio",
          400,
        );
      }

      try {
        return await ctx.db.$transaction(async (tx) => {
          const ownedSchedule = await tx.schedule.findFirst({
            where,
            select: {
              id: true,
              doctorId: true,
              dayOfWeek: true,
              doctor: { select: { clinicId: true } },
            },
          });
          if (!ownedSchedule)
            return trpcFailure(
              "SCHEDULE_NOT_FOUND",
              "Horario no encontrado",
              404,
            );
          if (
            input.locationId &&
            !(await tx.clinicLocation.findFirst({
              where: {
                id: input.locationId,
                clinicId: ownedSchedule.doctor.clinicId ?? "",
                isActive: true,
              },
              select: { id: true },
            }))
          )
            return trpcFailure(
              "INVALID_LOCATION",
              "Selecciona un consultorio activo de tu clínica.",
              400,
            );

          const block = {
            dayOfWeek: input.dayOfWeek ?? ownedSchedule.dayOfWeek,
            startTime: input.startTime,
            endTime: input.endTime,
            locationId: input.locationId,
          };
          if (await hasOverlappingBlock(tx, { ...ownedSchedule, ...block }))
            return overlapError();
          const schedule = await tx.schedule.update({
            where: { id: ownedSchedule.id },
            data: block,
          });
          return trpcSuccess(schedule, "Horario actualizado correctamente");
        }, serializable);
      } catch (error) {
        return scheduleWriteFailure(
          error,
          "No fue posible actualizar el horario",
        );
      }
    }),

  updateIsActive: protectedProcedure
    .input(scheduleIdSchema.extend({ isActive: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const where = manageableScheduleWhere(ctx.session.user, input.id);
      if (!where) {
        return trpcFailure("FORBIDDEN", "No tienes acceso a este horario", 403);
      }

      try {
        const ownedSchedule = await ctx.db.schedule.findFirst({
          where,
          select: { id: true, doctor: { select: { clinicId: true } } },
        });
        if (!ownedSchedule) {
          return trpcFailure(
            "SCHEDULE_NOT_FOUND",
            "Horario no encontrado",
            404,
          );
        }

        const schedule = await ctx.db.schedule.update({
          where: { id: ownedSchedule.id },
          data: { isActive: input.isActive },
          select: { isActive: true },
        });
        return trpcSuccess(
          schedule.isActive,
          "Estado actualizado correctamente",
        );
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "No fue posible actualizar el estado",
          500,
        );
      }
    }),

  delete: protectedProcedure
    .input(scheduleIdSchema)
    .mutation(async ({ input, ctx }) => {
      const where = manageableScheduleWhere(ctx.session.user, input.id);
      if (!where) {
        return trpcFailure("FORBIDDEN", "No tienes acceso a este horario", 403);
      }

      try {
        const ownedSchedule = await ctx.db.schedule.findFirst({
          where,
          select: { id: true, doctor: { select: { clinicId: true } } },
        });
        if (!ownedSchedule) {
          return trpcFailure(
            "SCHEDULE_NOT_FOUND",
            "Horario no encontrado",
            404,
          );
        }

        const schedule = await ctx.db.schedule.delete({
          where: { id: ownedSchedule.id },
        });
        return trpcSuccess(schedule, "Horario eliminado correctamente");
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "No fue posible eliminar el horario",
          500,
        );
      }
    }),

  getBookingRules: protectedProcedure.query(async ({ ctx }) => {
    const doctor = await ownedClinicDoctor(ctx.db, ctx.session.user);
    if (!doctor)
      return trpcFailure(
        "FORBIDDEN",
        "No puedes administrar esta agenda.",
        403,
      );
    const clinicId = doctor.clinic.id;
    const timezone = resolveTimeZone(doctor.clinic.timezone);
    const now = new Date();
    const [exceptions, settings] = await Promise.all([
      ctx.db.scheduleException.findMany({
        where: { clinicId, doctorId: doctor.id, endsAt: { gt: now } },
        orderBy: { startsAt: "asc" },
        select: {
          id: true,
          startsAt: true,
          endsAt: true,
          reason: true,
          note: true,
        },
      }),
      ctx.db.doctorBookingSettings.findUnique({
        where: { doctorId: doctor.id, clinicId },
        select: { bufferMinutes: true },
      }),
    ]);
    return trpcSuccess(
      {
        timezone,
        today: clinicToday(now, timezone),
        exceptions,
        bufferMinutes: settings?.bufferMinutes ?? 0,
      },
      "Reglas de disponibilidad obtenidas",
    );
  }),

  setBuffer: protectedProcedure
    .input(z.object({ bufferMinutes: z.number().int().min(0).max(120) }))
    .mutation(async ({ ctx, input }) => {
      const doctor = await ownedClinicDoctor(ctx.db, ctx.session.user);
      if (!doctor)
        return trpcFailure(
          "FORBIDDEN",
          "No puedes administrar esta agenda.",
          403,
        );
      try {
        await ctx.db.doctorBookingSettings.upsert({
          where: { doctorId: doctor.id, clinicId: doctor.clinic.id },
          create: {
            doctorId: doctor.id,
            clinicId: doctor.clinic.id,
            bufferMinutes: input.bufferMinutes,
          },
          update: { bufferMinutes: input.bufferMinutes },
        });
        return trpcSuccess(
          input.bufferMinutes,
          "Tiempo entre citas actualizado",
        );
      } catch (error) {
        return scheduleWriteFailure(
          error,
          "No fue posible actualizar el tiempo entre citas",
        );
      }
    }),

  createException: protectedProcedure
    .input(exceptionSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.db.$transaction(async (tx) => {
          const doctor = await ownedClinicDoctor(tx, ctx.session.user);
          if (!doctor)
            return trpcFailure(
              "FORBIDDEN",
              "No puedes administrar esta agenda.",
              403,
            );
          const clinicId = doctor.clinic.id;
          const timezone = resolveTimeZone(doctor.clinic.timezone);
          const startDay = localDate(input.startDate);
          const endDay = localDate(input.endDate);
          if (!startDay || !endDay || startDay > endDay)
            return trpcFailure(
              "INVALID_RANGE",
              "La fecha final debe ser igual o posterior a la fecha inicial.",
              400,
            );
          const startsAt = input.allDay
            ? clinicBoundary(input.startDate, 0, timezone)
            : clinicInstant(input.startDate, input.startTime, timezone);
          const endsAt = input.allDay
            ? clinicBoundary(calendarDay(shiftDay(endDay, 1)), 0, timezone)
            : clinicInstant(input.endDate, input.endTime, timezone);

          if (
            !startsAt ||
            !endsAt ||
            startsAt >= endsAt ||
            endsAt <= new Date()
          )
            return trpcFailure(
              "INVALID_RANGE",
              "Elige un rango válido que termine en el futuro.",
              400,
            );

          const appointments = await tx.appointment.findMany({
            where: {
              doctorId: doctor.id,
              OR: [{ clinicId }, { clinicId: null }],
              date: { gte: shiftDay(startDay, -1), lt: shiftDay(endDay, 1) },
              status: { in: ["PENDING", "CONFIRMED"] },
            },
            orderBy: [{ date: "asc" }, { time: "asc" }],
            select: {
              id: true,
              date: true,
              time: true,
              duration: true,
              patient: { select: { user: { select: { name: true } } } },
            },
          });
          const range = { start: startsAt.getTime(), end: endsAt.getTime() };
          const conflicts = appointments.flatMap((appointment) => {
            const interval = appointmentInterval(appointment, timezone);
            return interval && intersects(interval, range)
              ? [
                  {
                    id: appointment.id,
                    date: calendarDay(appointment.date),
                    time: appointment.time,
                    patientName: appointment.patient.user.name,
                  },
                ]
              : [];
          });
          const exception = await tx.scheduleException.create({
            data: {
              clinicId,
              doctorId: doctor.id,
              startsAt,
              endsAt,
              reason: input.reason,
              note: input.note || null,
            },
          });
          return trpcSuccess(
            { id: exception.id, conflicts },
            "Bloqueo guardado",
            201,
          );
        }, serializable);
      } catch (error) {
        return scheduleWriteFailure(error, "No fue posible guardar el bloqueo");
      }
    }),

  deleteException: protectedProcedure
    .input(scheduleIdSchema)
    .mutation(async ({ ctx, input }) => {
      const doctor = await ownedClinicDoctor(ctx.db, ctx.session.user);
      if (!doctor)
        return trpcFailure(
          "FORBIDDEN",
          "No puedes administrar esta agenda.",
          403,
        );
      try {
        return await ctx.db.$transaction(async (tx) => {
          const exception = await tx.scheduleException.findFirst({
            where: {
              id: input.id,
              doctorId: doctor.id,
              clinicId: doctor.clinic.id,
            },
          });
          if (!exception)
            return trpcFailure(
              "EXCEPTION_NOT_FOUND",
              "No se encontró el bloqueo.",
              404,
            );
          await tx.scheduleException.delete({ where: { id: exception.id } });
          await enqueueWaitlistRelease(tx, {
            id: "exception:" + exception.id,
            doctorId: exception.doctorId,
            clinicId: exception.clinicId,
            startsAt: exception.startsAt,
            endsAt: exception.endsAt,
          });
          return trpcSuccess(input.id, "Bloqueo eliminado");
        }, serializable);
      } catch (error) {
        return scheduleWriteFailure(
          error,
          "No fue posible eliminar el bloqueo",
        );
      }
    }),

  getAvailableSlots: publicProcedure
    .input(
      z.object({
        doctorId: z.string().min(1),
        serviceId: z.string().min(1).optional(),
        startDate: dateSchema,
        endDate: dateSchema,
        staff: z.boolean().optional(),
      }),
    )
    .query(async ({ input, ctx }) => {
      const requestedStart = localDate(input.startDate);
      const requestedEnd = localDate(input.endDate);
      if (!requestedStart || !requestedEnd || requestedStart > requestedEnd)
        return trpcFailure(
          "INVALID_DATE_RANGE",
          "El rango de fechas no es válido",
          400,
        );
      if (requestedEnd >= shiftDay(requestedStart, 31))
        return trpcFailure(
          "DATE_RANGE_TOO_LARGE",
          "La disponibilidad se consulta en rangos máximos de 31 días",
          400,
        );

      try {
        const workspace =
          input.staff && ctx.session?.user
            ? await staffWorkspace(
                { ...ctx, session: ctx.session },
                input.doctorId,
              )
            : null;
        const doctorScope = workspace
          ? { clinicId: workspace.clinicId }
          : bookableDoctorScope(sessionPatientUserId(ctx.session));
        const service = input.serviceId
          ? await ctx.db.service.findFirst({
              where: {
                id: input.serviceId,
                doctorId: input.doctorId,
                isActive: true,
                doctor: doctorScope,
                ...offeredModalities(),
              },
              select: { duration: true, modality: true },
            })
          : null;
        if (input.serviceId && !service) {
          return trpcFailure(
            "SERVICE_NOT_FOUND",
            "El servicio seleccionado no está disponible",
            404,
          );
        }

        const visibleDoctor = await ctx.db.doctor.findFirst({
          where: { id: input.doctorId, ...doctorScope },
          select: { id: true },
        });
        if (!visibleDoctor)
          return trpcFailure(
            "DOCTOR_NOT_FOUND",
            "El médico no está disponible",
            404,
          );

        const now = new Date();
        const availability = await getDoctorAvailability(ctx.db, {
          now,
          latest: bookingDeadline(now),
          doctorId: input.doctorId,
          startDate: input.startDate,
          endDate: input.endDate,
          duration: service?.duration ?? 30,
          modality: service?.modality,
        });
        const slots = availability.map(
          ({ date, time, available, block: { location } }) => {
            if (!location?.address)
              return { date, time, available, location: null };
            const destination =
              location.latitude !== null && location.longitude !== null
                ? `${location.latitude},${location.longitude}`
                : location.address;
            return {
              date,
              time,
              available,
              location: {
                name: location.name,
                address: location.address,
                directions: location.directions,
                mapsUrl:
                  "https://www.google.com/maps/dir/?api=1&destination=" +
                  encodeURIComponent(destination),
              },
            };
          },
        );

        return trpcSuccess(slots, "Slots disponibles obtenidos correctamente");
      } catch (error) {
        if (error instanceof GuestBookingError)
          return trpcFailure("FORBIDDEN", error.message, error.status);
        return trpcFailure(
          "INTERNAL_ERROR",
          "No fue posible obtener la disponibilidad",
          500,
        );
      }
    }),
});
