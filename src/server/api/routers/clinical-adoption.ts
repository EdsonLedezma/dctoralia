import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  calendarTokenHash,
  newCalendarToken,
} from "~/server/domain/calendar-feed/ics";
import {
  readClinicalHistory,
  saveClinicalHistory,
  saveClinicalHistoryInput,
} from "~/server/domain/clinical-history/history";
import {
  patientClinicalScope,
  resolveClinicalActor,
} from "~/server/domain/clinical/access";
import { recordClinicalRead } from "~/server/domain/clinical/audit";
import {
  ConsentError,
  consentScope,
  createConsent,
  signConsent,
} from "~/server/domain/consents/consents";
import { InvalidSignatureError } from "~/server/domain/consents/pdf";
import {
  createConsentInput,
  signConsentInput,
} from "~/server/domain/consents/schemas";
import { consentTemplateInput } from "~/server/domain/consents/template";
import {
  noteTemplateInput,
  quickPhraseInput,
} from "~/server/domain/note-templates/templates";

const clinicalProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const workspace = await ctx.getWorkspace();
  const actor = await resolveClinicalActor({
    db: ctx.db,
    userId: ctx.session.user.id,
    role: ctx.session.user.role,
    workspace,
  });
  if (!actor || !workspace)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Solo el médico puede acceder a esta sección.",
    });
  return next({ ctx: { actor, workspace, scope: consentScope(actor) } });
});

const patientInput = z.object({ patientId: z.string().cuid() });
const idInput = z.object({ id: z.string().cuid() });

function notFound(message: string): never {
  throw new TRPCError({ code: "NOT_FOUND", message });
}

function consentError(error: unknown): never {
  if (error instanceof ConsentError) {
    throw new TRPCError({
      code:
        error.code === "NOT_FOUND"
          ? "NOT_FOUND"
          : error.code === "STORAGE_UNAVAILABLE"
            ? "SERVICE_UNAVAILABLE"
            : "BAD_REQUEST",
      message: error.message,
    });
  }
  if (error instanceof InvalidSignatureError)
    throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "No se pudo guardar el consentimiento. Vuelve a intentarlo.",
  });
}

export const clinicalAdoptionRouter = createTRPCRouter({
  history: clinicalProcedure
    .input(patientInput)
    .query(async ({ ctx, input }) => {
      const result = await readClinicalHistory(
        ctx.db,
        ctx.actor,
        input.patientId,
      );
      return result ?? notFound("Paciente no disponible en este consultorio.");
    }),
  saveHistory: clinicalProcedure
    .input(saveClinicalHistoryInput)
    .mutation(async ({ ctx, input }) => {
      const result = await saveClinicalHistory(ctx.db, ctx.actor, input);
      if (result.status === "saved") return result.history;
      if (result.status === "missing")
        notFound("Paciente no disponible en este consultorio.");
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "La historia clínica cambió. Abre la versión guardada antes de editar.",
      });
    }),
  consentTemplates: clinicalProcedure.query(({ ctx }) =>
    ctx.db.consentTemplate.findMany({
      where: { clinicId: ctx.actor.clinicId },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    }),
  ),
  saveConsentTemplate: clinicalProcedure
    .input(consentTemplateInput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const clinicId = ctx.actor.clinicId;
      if (!id)
        return ctx.db.consentTemplate.create({ data: { ...data, clinicId } });
      const template = await ctx.db.consentTemplate.updateMany({
        where: { id, clinicId },
        data,
      });
      if (!template.count)
        notFound("Plantilla no disponible en este consultorio.");
      return { id };
    }),
  consents: clinicalProcedure
    .input(patientInput)
    .query(async ({ ctx, input }) => {
      const patient = await ctx.db.patient.findFirst({
        where: { id: input.patientId, ...patientClinicalScope(ctx.actor) },
        select: { id: true },
      });
      if (!patient) notFound("Paciente no disponible en este consultorio.");
      const consents = await ctx.db.informedConsent.findMany({
        where: { ...ctx.scope, patientId: patient.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      });
      if (consents.length)
        await recordClinicalRead(ctx.db, ctx.actor, {
          patientId: patient.id,
          resourceType: "INFORMED_CONSENT_LIST",
          resourceId: patient.id,
        });
      return consents;
    }),
  createConsent: clinicalProcedure
    .input(createConsentInput)
    .mutation(async ({ ctx, input }) => {
      try {
        return await createConsent(
          ctx.db,
          ctx.actor,
          ctx.workspace.clinic,
          input,
        );
      } catch (error) {
        consentError(error);
      }
    }),
  signConsent: clinicalProcedure
    .input(signConsentInput)
    .mutation(async ({ ctx, input }) => {
      try {
        return await signConsent(ctx.db, ctx.actor, input);
      } catch (error) {
        consentError(error);
      }
    }),
  noteTools: clinicalProcedure.query(async ({ ctx }) => {
    const [templates, phrases] = await Promise.all([
      ctx.db.clinicalNoteTemplate.findMany({
        where: ctx.scope,
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
      ctx.db.clinicalQuickPhrase.findMany({
        where: ctx.scope,
        orderBy: [{ label: "asc" }, { id: "asc" }],
      }),
    ]);
    return { templates, phrases };
  }),
  saveNoteTemplate: clinicalProcedure
    .input(noteTemplateInput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      if (!id)
        return ctx.db.clinicalNoteTemplate.create({
          data: { ...ctx.scope, ...data },
        });
      const template = await ctx.db.clinicalNoteTemplate.updateMany({
        where: { ...ctx.scope, id },
        data,
      });
      if (!template.count) notFound("Plantilla de nota no disponible.");
      return { id };
    }),
  deleteNoteTemplate: clinicalProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.clinicalNoteTemplate.deleteMany({
        where: { ...ctx.scope, id: input.id },
      });
      if (!result.count) notFound("Plantilla de nota no disponible.");
    }),
  saveQuickPhrase: clinicalProcedure
    .input(quickPhraseInput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      if (!id)
        return ctx.db.clinicalQuickPhrase.create({
          data: { ...ctx.scope, ...data },
        });
      const phrase = await ctx.db.clinicalQuickPhrase.updateMany({
        where: { ...ctx.scope, id },
        data,
      });
      if (!phrase.count) notFound("Frase rápida no disponible.");
      return { id };
    }),
  deleteQuickPhrase: clinicalProcedure
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      const result = await ctx.db.clinicalQuickPhrase.deleteMany({
        where: { ...ctx.scope, id: input.id },
      });
      if (!result.count) notFound("Frase rápida no disponible.");
    }),
  calendarStatus: clinicalProcedure.query(({ ctx }) =>
    ctx.db.doctorCalendarFeed.findUnique({
      where: { doctorId: ctx.actor.doctorId },
      select: { rotatedAt: true },
    }),
  ),
  rotateCalendar: clinicalProcedure.mutation(async ({ ctx }) => {
    const token = newCalendarToken();
    const tokenHash = calendarTokenHash(token);
    const doctorId = ctx.actor.doctorId;
    await ctx.db.doctorCalendarFeed.upsert({
      where: { doctorId },
      create: { doctorId, tokenHash },
      update: { tokenHash },
    });
    return { path: `/api/calendar/${token}.ics` };
  }),
});
