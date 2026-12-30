import { offeredModalities } from "~/server/domain/telemedicine/modality";
import { z } from "zod";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { env } from "~/env";
import { enforceRateLimit } from "~/server/security/rate-limit";
import { resolveTimeZone } from "~/server/domain/availability/clinic-time";
import {
  publicBookingInput,
  staffBookingInput,
} from "~/server/domain/booking/guest-booking.schema";
import {
  accountBookingPatient,
  sessionPatientUserId,
} from "~/server/domain/booking/booking-patient";
import {
  bookableDoctorScope,
  doctorAgendaPatientScope,
} from "~/server/domain/patients/relationship";
import {
  availabilityLocationSelect,
  bookableBlocks,
} from "~/server/domain/availability/doctor-availability";
import {
  createGuestBooking,
  GuestBookingError,
} from "~/server/domain/booking/guest-booking";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";
import {
  resolveOperationalActor,
  selectedDoctorCookie,
} from "~/server/domain/workspaces/operational-actor";
import type { PrismaClient, Role } from "@prisma/client";
import type { WorkspaceContext } from "~/server/domain/workspaces/workspace-context";

type StaffContext = {
  db: PrismaClient;
  session: { user: { id: string; role: Role } };
  headers: Headers;
  getWorkspace: () => Promise<WorkspaceContext | null>;
};
export async function staffWorkspace(
  ctx: StaffContext,
  requestedDoctorId?: string,
) {
  const workspace = await ctx.getWorkspace();
  if (!workspace || ctx.session.user.role !== "DOCTOR")
    throw new GuestBookingError(
      "Selecciona un consultorio con permiso de agenda.",
      403,
    );
  const receptionist = workspace.membershipRole === "RECEPTIONIST";
  const allowed = receptionist
    ? (
        await ctx.db.agendaAdministrator.findMany({
          where: {
            userId: ctx.session.user.id,
            clinicId: workspace.clinicId,
            active: true,
            doctor: {
              clinicId: workspace.clinicId,
              bookingSettings: { agendaAdminEnabled: true },
            },
          },
          select: { doctorId: true },
        })
      ).map((item) => item.doctorId)
    : (
        await ctx.db.doctor.findMany({
          where: {
            clinicId: workspace.clinicId,
            ...(["OWNER", "ADMIN"].includes(workspace.membershipRole)
              ? {}
              : { userId: ctx.session.user.id }),
          },
          select: { id: true },
        })
      ).map((item) => item.id);
  const ownDoctor = receptionist
    ? null
    : await ctx.db.doctor.findUnique({
        where: { userId: ctx.session.user.id },
        select: { id: true },
      });
  const fallback =
    ownDoctor && allowed.includes(ownDoctor.id) ? ownDoctor.id : allowed[0];
  const requested = requestedDoctorId ?? selectedDoctorCookie(ctx.headers);
  const doctorId =
    requested && allowed.includes(requested)
      ? requested
      : !requestedDoctorId
        ? fallback
        : undefined;
  if (!doctorId)
    throw new GuestBookingError(
      "No tienes permiso para operar esta agenda.",
      403,
    );
  if (receptionist) {
    const actor = await resolveOperationalActor(
      ctx.db,
      ctx.session.user,
      workspace,
      doctorId,
    );
    if (actor.operationalDoctorId !== doctorId)
      throw new GuestBookingError(
        "No tienes permiso para operar esta agenda.",
        403,
      );
  }
  return { ...workspace, doctorId, allowed, receptionist };
}
function failure(error: unknown) {
  if (error instanceof GuestBookingError)
    return trpcFailure(error.code, error.message, error.status);
  return trpcFailure(
    "BOOKING_UNAVAILABLE",
    "No se pudo guardar la solicitud. Consulta disponibilidad antes de reintentar.",
    409,
  );
}
export const guestBookingRouter = createTRPCRouter({
  /** Contact shown read-only to a signed-in patient; null for visitors. */
  bookingContact: publicProcedure
    .input(z.object({ doctorId: z.string().cuid() }))
    .query(async ({ ctx, input }) => {
      const userId = sessionPatientUserId(ctx.session);
      if (!userId) return trpcSuccess(null, "Reserva sin cuenta.");
      try {
        const doctor = await ctx.db.doctor.findFirst({
          where: { id: input.doctorId, ...bookableDoctorScope(userId) },
          select: { clinicId: true },
        });
        const patient = doctor?.clinicId
          ? await accountBookingPatient(ctx.db, userId, {
              doctorId: input.doctorId,
              clinicId: doctor.clinicId,
            })
          : null;
        return trpcSuccess(
          patient && { name: patient.user.name, phone: patient.phone },
          "Datos de contacto de tu ficha.",
        );
      } catch {
        return trpcFailure(
          "INTERNAL_ERROR",
          "No pudimos consultar tus datos.",
          500,
        );
      }
    }),
  publicCreate: publicProcedure
    .input(publicBookingInput)
    .mutation(async ({ ctx, input }) => {
      const origin = ctx.headers.get("origin");
      let expectedOrigin: string;
      try {
        expectedOrigin =
          env.NODE_ENV === "production" && env.APP_URL
            ? new URL(env.APP_URL).origin
            : new URL("http://" + (ctx.headers.get("host") ?? "localhost:3000"))
                .origin;
      } catch {
        return trpcFailure(
          "UNAVAILABLE",
          "La reserva pública no está configurada.",
          503,
        );
      }
      if (!origin || origin !== expectedOrigin)
        return trpcFailure("FORBIDDEN", "Solicitud no permitida.", 403);
      const patientUserId = sessionPatientUserId(ctx.session);
      if (!patientUserId) {
        if (!input.name || !input.phone || !input.email)
          return trpcFailure(
            "CONTACT_REQUIRED",
            "Escribe tu nombre, correo y teléfono.",
            400,
          );
        if (!input.contactConsent)
          return trpcFailure(
            "CONSENT_REQUIRED",
            "Autoriza los mensajes por WhatsApp para recibir la confirmación de tu cita.",
            400,
          );
      }
      const limited = await enforceRateLimit(
        new Request(origin + "/api/trpc", { headers: ctx.headers }),
        "registration",
        [patientUserId ?? input.phone ?? ""],
      );
      if (limited)
        return trpcFailure(
          "RATE_LIMITED",
          "Espera unos minutos antes de solicitar otra cita.",
          limited.status,
        );
      if (!input.intake)
        return trpcFailure(
          "INTAKE_REQUIRED",
          "Cuéntale al doctor el motivo de tu consulta.",
          400,
        );
      try {
        const doctor = patientUserId
          ? await ctx.db.doctor.findFirst({
              where: {
                id: input.doctorId,
                ...bookableDoctorScope(patientUserId),
              },
              select: { clinicId: true },
            })
          : null;
        if (patientUserId && !doctor?.clinicId)
          return trpcFailure(
            "BOOKING_UNAVAILABLE",
            "El consultorio no está disponible.",
            404,
          );
        const patient =
          patientUserId && doctor?.clinicId
            ? await accountBookingPatient(ctx.db, patientUserId, {
                doctorId: input.doctorId,
                clinicId: doctor.clinicId,
              })
            : null;
        if (patientUserId && !patient) {
          return trpcFailure(
            "PATIENT_PROFILE_REQUIRED",
            "No se pudo recuperar tu ficha. Contacta al consultorio antes de enviar otra solicitud.",
            409,
          );
        }
        const result = await createGuestBooking(
          ctx.db,
          {
            ...input,
            name: patient?.user.name ?? input.name ?? "",
            phone: patient?.phone ?? input.phone ?? "",
          },
          {
            publicRequest: true,
            actorUserId: patientUserId,
            existingPatientId: patient?.id,
          },
        );
        return trpcSuccess(
          result,
          result.checkoutUrl
            ? "Continúa a Stripe para pagar el anticipo."
            : "Solicitud enviada. El consultorio debe confirmar el horario.",
          201,
        );
      } catch (error) {
        return failure(error);
      }
    }),
  staffContext: protectedProcedure.query(async ({ ctx }) => {
    try {
      const workspace = await staffWorkspace(ctx);
      const doctors = await ctx.db.doctor.findMany({
        where: { clinicId: workspace.clinicId, id: { in: workspace.allowed } },
        select: {
          id: true,
          userId: true,
          user: { select: { name: true } },
          services: {
            where: {
              clinicId: workspace.clinicId,
              isActive: true,
              ...offeredModalities(),
            },
            select: { id: true, name: true, duration: true, modality: true },
          },
          schedules: {
            where: { isActive: true },
            select: { clinicId: true, locationId: true },
          },
        },
        orderBy: { createdAt: "asc" },
      });
      const locations = await ctx.db.clinicLocation.findMany({
        where: { clinicId: workspace.clinicId, isActive: true },
        select: availabilityLocationSelect,
      });
      const agendas = doctors.map(
        ({ userId: _userId, schedules, ...doctor }) => {
          const onlyVideo =
            doctor.services.length > 0 &&
            doctor.services.every(({ modality }) => modality === "VIDEO");
          // Video visits need no address.
          const hasLocation =
            onlyVideo || locations.some(({ address }) => address?.trim());
          const modality = onlyVideo ? "VIDEO" : "PRESENCIAL";
          return {
            ...doctor,
            setup: {
              hasLocation,
              hasService: doctor.services.length > 0,
              // With several locations, a block must say which one it uses.
              hasSchedule: hasLocation
                ? bookableBlocks(
                    schedules,
                    locations,
                    workspace.clinicId,
                    modality,
                  ).length > 0
                : schedules.length > 0,
            },
          };
        },
      );
      return trpcSuccess(
        {
          doctors: agendas,
          defaultDoctorId: workspace.doctorId,
          setup: agendas.find(({ id }) => id === workspace.doctorId)?.setup ?? {
            hasLocation: false,
            hasService: false,
            hasSchedule: false,
          },
          isReceptionist: workspace.receptionist,
          timezone: resolveTimeZone(workspace.clinic.timezone),
        },
        "Agenda del consultorio.",
      );
    } catch (error) {
      return failure(error);
    }
  }),
  contacts: protectedProcedure
    .input(
      z.object({
        search: z.string().trim().max(100).optional(),
        doctorId: z.string().cuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        const workspace = await staffWorkspace(ctx, input.doctorId);
        const search = input.search ?? "";
        const digits = search.replace(/\D/g, "");
        const agenda = {
          clinicId: workspace.clinicId,
          doctorId: workspace.doctorId,
        };
        const contacts = await ctx.db.patient.findMany({
          where: {
            AND: [
              doctorAgendaPatientScope(agenda),
              ...(search
                ? [
                    {
                      OR: [
                        {
                          user: {
                            name: {
                              contains: search,
                              mode: "insensitive" as const,
                            },
                          },
                        },
                        {
                          user: {
                            email: {
                              equals: search,
                              mode: "insensitive" as const,
                            },
                          },
                        },
                        {
                          contactEmail: {
                            contains: search,
                            mode: "insensitive" as const,
                          },
                        },
                        ...(digits.length >= 4
                          ? [{ phone: { contains: digits } }]
                          : []),
                      ],
                    },
                  ]
                : []),
            ],
          },
          select: {
            id: true,
            phone: true,
            contactEmail: true,
            user: { select: { name: true, email: true } },
            doctorPatients: { where: agenda, select: { id: true }, take: 1 },
          },
          take: 50,
          orderBy: { updatedAt: "desc" },
        });
        return trpcSuccess(
          contacts.map(({ doctorPatients, ...contact }) => ({
            ...contact,
            isPatient: doctorPatients.length > 0,
          })),
          "Confirma con la persona si alguno de estos contactos corresponde.",
        );
      } catch (error) {
        return failure(error);
      }
    }),
  staffCreate: protectedProcedure
    .input(staffBookingInput)
    .mutation(async ({ ctx, input }) => {
      try {
        const workspace = await staffWorkspace(ctx, input.doctorId);
        const result = await createGuestBooking(ctx.db, input, {
          publicRequest: false,
          clinicId: workspace.clinicId,
          actorUserId: ctx.session.user.id,
          existingPatientId: input.existingPatientId,
          allowDuplicate: input.allowDuplicate,
        });
        return trpcSuccess(
          result,
          "Cita registrada, pendiente de confirmación.",
          201,
        );
      } catch (error) {
        return failure(error);
      }
    }),
});
