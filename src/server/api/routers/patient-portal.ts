import { Prisma } from "@prisma/client";
import { hash, verify } from "argon2";
import { z } from "zod";
import { env } from "~/env";
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from "~/server/api/trpc";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";
import {
  portalTokenHash,
  portalTokenValid,
} from "~/server/domain/patient-portal/token";
import {
  claimInvitation,
  openInvitationAttempt,
} from "~/server/domain/patient-portal/claim";
import { preparePortalInvitation } from "~/server/domain/patient-portal/consultation-completed";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";
const tokenInput = z.string().min(40).max(100);
const accountConflict = () =>
  trpcFailure(
    "ACCOUNT_CONFLICT",
    "No pudimos usar ese correo con esa contraseña. Si ya tienes cuenta, escribe su contraseña; si no, prueba otro correo.",
    409,
  );
const invitationFailure = (status: "INVALID" | "LIMITED") =>
  status === "LIMITED"
    ? trpcFailure(
        "INVITATION_LIMITED",
        "Solicita un nuevo enlace al consultorio.",
        429,
      )
    : trpcFailure(
        "INVALID_INVITATION",
        "El enlace no está disponible. Inicia sesión si tu cuenta ya está activa.",
        409,
      );
const activationFailure = () =>
  trpcFailure(
    "ACTIVATION_UNAVAILABLE",
    "No se pudo activar el acceso. Revisa el enlace o solicita uno nuevo.",
    409,
  );

export const patientPortalRouter = createTRPCRouter({
  inspect: publicProcedure
    .input(z.object({ token: tokenInput }).strict())
    .mutation(async ({ ctx, input }) => {
      try {
        const invite = await ctx.db.patientPortalInvitation.findUnique({
          where: { tokenHash: portalTokenHash(input.token) },
          select: {
            expiresAt: true,
            consumedAt: true,
            recipientPhone: true,
            patient: {
              select: {
                contactEmail: true,
                user: { select: { name: true, email: true, isGuest: true } },
                accountLink: { select: { active: true } },
              },
            },
            doctor: { select: { user: { select: { name: true } } } },
          },
        });
        if (!invite || !portalTokenValid(invite.expiresAt, invite.consumedAt))
          return trpcFailure(
            "INVALID_INVITATION",
            "El enlace venció o ya fue utilizado. Solicita otro al consultorio.",
            404,
          );
        const { contactEmail, user, accountLink } = invite.patient;
        const alreadyActive = !user.isGuest || accountLink?.active === true;
        return trpcSuccess(
          {
            name: user.name,
            doctorName: invite.doctor.user.name,
            phoneSuffix: invite.recipientPhone.slice(-4),
            contactEmail: alreadyActive ? null : (contactEmail ?? user.email),
            expiresAt: invite.expiresAt,
            alreadyActive,
          },
          "Invitación disponible.",
        );
      } catch {
        return trpcFailure(
          "PORTAL_UNAVAILABLE",
          "No fue posible completar la operación. Intenta nuevamente.",
          500,
        );
      }
    }),
  claim: publicProcedure
    .input(
      z
        .object({
          token: tokenInput,
          email: z.string().trim().toLowerCase().email().max(128),
          password: z.string().min(1).max(128),
          /** The person says they already have an account: never create one. */
          existingAccount: z.boolean().default(false),
          acceptedTerms: z.literal(true),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      // Checked before looking anything up, so it says nothing about the email.
      if (!input.existingAccount && input.password.length < 10)
        return trpcFailure(
          "WEAK_PASSWORD",
          "La contraseña debe tener al menos 10 caracteres.",
          400,
        );
      try {
        const attempt = await openInvitationAttempt(ctx.db, input.token);
        if (attempt.status !== "OPEN") return invitationFailure(attempt.status);

        const existing = await ctx.db.user.findUnique({
          where: { email: input.email },
          select: { id: true, password: true, isGuest: true, role: true },
        });
        if (existing && !existing.isGuest) {
          if (
            existing.role !== "PATIENT" ||
            !existing.password ||
            !(await verify(existing.password, input.password))
          )
            return accountConflict();
          await claimInvitation(ctx.db, attempt.invitation, {
            accountUserId: existing.id,
          });
        } else {
          const passwordHash = await hash(input.password);
          if (input.existingAccount) return accountConflict();
          await claimInvitation(ctx.db, attempt.invitation, {
            activate: { email: input.email, passwordHash },
          });
        }
        return trpcSuccess(
          { login: input.email },
          "Tu acceso está listo. Ya puedes ver a tus doctores.",
        );
      } catch (error) {
        return error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
          ? accountConflict()
          : activationFailure();
      }
    }),
  linkToMyAccount: protectedProcedure
    .input(z.object({ token: tokenInput, confirmed: z.literal(true) }).strict())
    .mutation(async ({ ctx, input }) => {
      try {
        const account = await ctx.db.user.findFirst({
          where: {
            id: ctx.session.user.id,
            role: "PATIENT",
            isGuest: false,
          },
          select: { id: true },
        });
        if (ctx.session.user.role !== "PATIENT" || !account)
          return trpcFailure(
            "FORBIDDEN",
            "Inicia sesión con tu cuenta de paciente.",
            403,
          );
        const attempt = await openInvitationAttempt(ctx.db, input.token);
        if (attempt.status !== "OPEN") return invitationFailure(attempt.status);
        await claimInvitation(ctx.db, attempt.invitation, {
          accountUserId: account.id,
        });
        return trpcSuccess(null, "Tu doctor ya aparece en tu cuenta.");
      } catch {
        return activationFailure();
      }
    }),
  getSettings: protectedProcedure.query(async ({ ctx }) => {
    try {
      const workspace = await ctx.getWorkspace();
      if (
        !workspace ||
        workspace.membershipRole === "RECEPTIONIST" ||
        ctx.session.user.role !== "DOCTOR"
      )
        return trpcFailure(
          "FORBIDDEN",
          "Solo el doctor puede configurar las reservas.",
          403,
        );
      const doctor = await ctx.db.doctor.findFirst({
        where: { userId: ctx.session.user.id, clinicId: workspace.clinicId },
        select: { id: true, phone: true, bookingSettings: true },
      });
      if (!doctor)
        return trpcFailure("FORBIDDEN", "Selecciona tu consultorio.", 403);
      return trpcSuccess(
        {
          supportPhone: doctor.bookingSettings?.supportPhone ?? doctor.phone,
          cancellationNoticeHours:
            doctor.bookingSettings?.cancellationNoticeHours ?? 0,
          publicBookingEnabled:
            doctor.bookingSettings?.publicBookingEnabled ?? true,
          sendConfirmation: doctor.bookingSettings?.sendConfirmation ?? true,
          inviteAfterConsultation:
            doctor.bookingSettings?.inviteAfterConsultation ?? true,
          confirmationsReady:
            env.SENT_ENABLED === "true" &&
            env.DEMO_MODE !== "true" &&
            !!(
              doctor.bookingSettings?.confirmationTemplate ??
              env.SENT_APPOINTMENT_CONFIRMATION_TEMPLATE
            ),
          invitationsReady:
            env.SENT_ENABLED === "true" &&
            env.DEMO_MODE !== "true" &&
            !!env.APP_URL &&
            !!(
              doctor.bookingSettings?.invitationTemplate ??
              env.SENT_PORTAL_INVITATION_TEMPLATE
            ),
        },
        "Configuración de reservas.",
      );
    } catch {
      return trpcFailure(
        "PORTAL_UNAVAILABLE",
        "No fue posible completar la operación. Intenta nuevamente.",
        500,
      );
    }
  }),
  configure: protectedProcedure
    .input(
      z
        .object({
          supportPhone: z.string().trim().min(10).max(25),
          cancellationNoticeHours: z.number().int().min(0).max(168).optional(),
          publicBookingEnabled: z.boolean(),
          sendConfirmation: z.boolean(),
          inviteAfterConsultation: z.boolean(),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const workspace = await ctx.getWorkspace();
        if (
          !workspace ||
          workspace.membershipRole === "RECEPTIONIST" ||
          ctx.session.user.role !== "DOCTOR"
        )
          return trpcFailure(
            "FORBIDDEN",
            "Solo el doctor puede configurar las reservas.",
            403,
          );
        const phone = normalizeVoicePhone(input.supportPhone);
        if (!phone)
          return trpcFailure(
            "INVALID_PHONE",
            "Escribe un teléfono válido con código de país.",
            400,
          );
        const doctor = await ctx.db.doctor.findFirst({
          where: { userId: ctx.session.user.id, clinicId: workspace.clinicId },
          select: { id: true },
        });
        if (!doctor)
          return trpcFailure("FORBIDDEN", "Selecciona tu consultorio.", 403);
        const settings = await ctx.db.doctorBookingSettings.upsert({
          where: { doctorId: doctor.id },
          update: { ...input, supportPhone: phone },
          create: {
            doctorId: doctor.id,
            clinicId: workspace.clinicId,
            ...input,
            supportPhone: phone,
          },
          select: { id: true },
        });
        return trpcSuccess(settings, "Preferencias guardadas.");
      } catch {
        return trpcFailure(
          "PORTAL_UNAVAILABLE",
          "No fue posible completar la operación. Intenta nuevamente.",
          500,
        );
      }
    }),
  resendInvitation: protectedProcedure
    .input(z.object({ patientId: z.string().cuid() }).strict())
    .mutation(async ({ ctx, input }) => {
      try {
        const workspace = await ctx.getWorkspace();
        if (
          !workspace ||
          workspace.membershipRole === "RECEPTIONIST" ||
          ctx.session.user.role !== "DOCTOR"
        )
          return trpcFailure(
            "FORBIDDEN",
            "Solo el doctor puede invitar al portal.",
            403,
          );
        const encounter = await ctx.db.clinicalEncounter.findFirst({
          where: {
            patientId: input.patientId,
            clinicId: workspace.clinicId,
            doctor: { userId: ctx.session.user.id },
            status: "SIGNED",
          },
          orderBy: { signedAt: "desc" },
          select: {
            id: true,
            doctorId: true,
            clinicId: true,
            patientId: true,
            appointmentId: true,
          },
        });
        if (!encounter)
          return trpcFailure(
            "CONSULTATION_REQUIRED",
            "Primero finaliza una consulta de este paciente.",
            409,
          );
        const recent = await ctx.db.patientPortalInvitation.findUnique({
          where: { encounterId: encounter.id },
          select: { updatedAt: true },
        });
        if (recent && recent.updatedAt.getTime() > Date.now() - 60_000)
          return trpcFailure(
            "RATE_LIMITED",
            "Espera un minuto antes de reenviar la invitación.",
            429,
          );
        const result = await ctx.db.$transaction(
          (tx) => preparePortalInvitation(tx, encounter, true),
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
        return result.queued
          ? trpcSuccess(null, "Invitación en cola de envío.")
          : trpcFailure(
              "INVITATION_NOT_SENT",
              "No se envió: revisa consentimiento, teléfono, configuración o si el paciente ya tiene cuenta.",
              409,
            );
      } catch {
        return trpcFailure(
          "PORTAL_UNAVAILABLE",
          "No fue posible completar la operación. Intenta nuevamente.",
          500,
        );
      }
    }),
});
