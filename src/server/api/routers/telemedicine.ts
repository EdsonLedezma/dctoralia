import { z } from "zod";
import { env } from "~/env";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { dailyVideoProvider } from "~/server/integrations/video/daily";
import {
  teleconsultationConsent,
  videoWindowState,
} from "~/server/domain/telemedicine/access";
import { resolveVideoAccess } from "~/server/domain/telemedicine/appointment-access";
import { videoEnabled } from "~/server/domain/telemedicine/modality";
import { trpcFailure, trpcSuccess } from "~/types/trpc-response";

const credentials = z.object({
  appointmentId: z.string().cuid(),
  signature: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
});

function accessDenied() {
  return trpcFailure(
    "VIDEO_ACCESS_DENIED",
    "La sala no está disponible. Revisa el horario y el enlace de tu confirmación.",
    403,
  );
}

export const telemedicineRouter = createTRPCRouter({
  lobby: publicProcedure.input(credentials).mutation(async ({ ctx, input }) => {
    if (!videoEnabled()) return accessDenied();
    const access = await resolveVideoAccess(ctx.db, input, ctx.session?.user);
    if (!access) return accessDenied();
    return trpcSuccess(
      {
        role: access.role,
        guest: !ctx.session?.user,
        state: access.state,
        opensAt: access.room.nbf * 1000,
        consent:
          access.role === "patient" && !access.consented
            ? teleconsultationConsent
            : null,
        patientId:
          access.role === "doctor" ? access.appointment.patientId : null,
      },
      "Sala de espera",
    );
  }),

  join: publicProcedure
    .input(credentials.extend({ consentVersion: z.number().int().optional() }))
    .mutation(async ({ ctx, input }) => {
      const apiKey = env.DAILY_API_KEY;
      if (!apiKey?.trim()) return accessDenied();
      const actor = ctx.session?.user;
      const access = await resolveVideoAccess(ctx.db, input, actor);
      if (!access || (access.state !== "open" && access.state !== "waiting"))
        return accessDenied();
      const { appointment, role, room } = access;
      if (role === "patient" && !access.consented) {
        if (input.consentVersion !== teleconsultationConsent.version) {
          return trpcFailure(
            "CONSENT_REQUIRED",
            "Revisa y acepta el consentimiento de teleconsulta.",
            409,
          );
        }
        const consent = {
          appointmentId: appointment.id,
          ...teleconsultationConsent,
        };
        await ctx.db.$transaction(async (tx) => {
          const source = actor ? "PORTAL" : "SIGNED_LINK";
          const recorded = await tx.teleconsultationConsent.createMany({
            data: {
              ...consent,
              clinicId: appointment.clinicId,
              actorUserId: actor?.id,
              source,
            },
            skipDuplicates: true,
          });
          if (recorded.count === 1) {
            await tx.clinicalAuditEvent.create({
              data: {
                clinicId: appointment.clinicId,
                patientId: appointment.patientId,
                actorUserId: actor?.id,
                resourceType: "APPOINTMENT",
                resourceId: appointment.id,
                action: "TELECONSULTATION_CONSENT_ACCEPTED",
                metadata: { version: consent.version, source },
              },
            });
          }
        });
      }
      if (access.state === "waiting")
        return trpcSuccess<{ iframeUrl: string | null }>(
          { iframeUrl: null },
          "Esperando al profesional",
        );

      try {
        const frame = await dailyVideoProvider(apiKey).createAccess(room, role);
        const latest = await resolveVideoAccess(ctx.db, input, actor);
        if (
          latest?.state !== "open" ||
          latest.room.name !== room.name ||
          videoWindowState(room) !== "open"
        )
          return accessDenied();

        if (
          role === "doctor" &&
          latest.appointment.videoOpenedRoom !== room.name
        ) {
          const opened = await ctx.db.appointment.updateMany({
            where: {
              id: appointment.id,
              clinicId: appointment.clinicId,
              doctorId: appointment.doctorId,
              patientId: appointment.patientId,
              date: appointment.date,
              time: appointment.time,
              duration: appointment.duration,
              status: "CONFIRMED",
            },
            data: { videoOpenedRoom: room.name },
          });
          if (opened.count !== 1) return accessDenied();
        }
        return trpcSuccess(frame, "Acceso a la sala");
      } catch {
        return trpcFailure(
          "VIDEO_PROVIDER_UNAVAILABLE",
          "No se pudo abrir la videollamada. Inténtalo de nuevo.",
          503,
        );
      }
    }),
});
