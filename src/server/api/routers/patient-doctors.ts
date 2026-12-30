import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  appointmentTimeZone,
  calendarDay,
  clinicInstant,
  shiftDay,
} from "~/server/domain/availability/clinic-time";
import {
  accountPatientScope,
  bookableDoctorScope,
} from "~/server/domain/patients/relationship";
import { offeredModalities } from "~/server/domain/telemedicine/modality";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";

export const patientDoctorsRouter = createTRPCRouter({
  /** Every doctor of this person, across all the fichas joined to the account. */
  list: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.session.user.role !== "PATIENT")
      return trpcFailure(
        "FORBIDDEN",
        "Inicia sesión con tu cuenta de paciente.",
        403,
      );
    const userId = ctx.session.user.id;
    const patient = accountPatientScope(userId);
    const now = new Date();
    try {
      const doctors = await ctx.db.doctor.findMany({
        where: {
          OR: [
            { doctorPatients: { some: { patient } } },
            { appointments: { some: { patient, paymentHoldUntil: null } } },
          ],
        },
        select: {
          id: true,
          specialty: true,
          user: { select: { id: true, name: true, image: true } },
          clinic: { select: { name: true, timezone: true } },
          appointments: {
            where: {
              patient,
              paymentHoldUntil: null,
              status: { in: ["PENDING", "CONFIRMED"] },
              // Dates are clinic-local labels; the exact time is checked below.
              date: { gte: shiftDay(now, -2) },
            },
            select: {
              id: true,
              date: true,
              time: true,
              status: true,
              clinic: { select: { timezone: true } },
              location: { select: { timezone: true } },
            },
            orderBy: [{ date: "asc" }, { time: "asc" }],
          },
        },
        orderBy: { user: { name: "asc" } },
      });
      const bookable = await ctx.db.doctor.findMany({
        where: {
          AND: [
            { id: { in: doctors.map(({ id }) => id) } },
            { clinicId: { not: null } },
            { services: { some: { isActive: true, ...offeredModalities() } } },
            {
              OR: [
                { bookingSettings: null },
                { bookingSettings: { publicBookingEnabled: true } },
                // Closing public requests does not close them to own patients.
                { doctorPatients: { some: { patient } } },
              ],
            },
            bookableDoctorScope(userId),
          ],
        },
        select: { id: true },
      });
      const canBook = new Set(bookable.map(({ id }) => id));
      return trpcSuccess(
        doctors.map((doctor) => {
          const next = doctor.appointments.find((appointment) => {
            const instant = clinicInstant(
              calendarDay(appointment.date),
              appointment.time,
              appointmentTimeZone({ ...appointment, doctor }),
            );
            return instant !== null && instant > now;
          });
          return {
            doctorId: doctor.id,
            userId: doctor.user.id,
            name: doctor.user.name,
            image: doctor.user.image,
            specialty: doctor.specialty,
            clinicName: doctor.clinic?.name ?? null,
            nextAppointment: next
              ? {
                  id: next.id,
                  date: next.date,
                  time: next.time,
                  status: next.status,
                }
              : null,
            canBook: canBook.has(doctor.id),
          };
        }),
        "Tus doctores",
      );
    } catch {
      return trpcFailure(
        "INTERNAL_ERROR",
        "No pudimos cargar a tus doctores.",
        500,
      );
    }
  }),
});
