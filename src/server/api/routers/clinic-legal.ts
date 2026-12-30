import { sessionPatientUserId } from "~/server/domain/booking/booking-patient";
import { bookableDoctorScope } from "~/server/domain/patients/relationship";
import { TRPCError } from "@trpc/server";
import { Prisma, type PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "~/env";
import { clinicPrivacyTemplate, privacyNoticeSchema } from "~/lib/legal/clinic-privacy";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "~/server/api/trpc";
import { patientArcoAccess } from "~/server/domain/clinic-legal/access";
import { arcoResponseDue, arcoTransition, extraNonbusinessDates } from "~/server/domain/clinic-legal/arco";
import { addBusinessDays, deadlineAlert, localDate } from "~/server/domain/clinic-legal/business-days";
import {
  arcoChannels, arcoDigest, deliverArcoCode, newArcoCode,
  OTP_ATTEMPTS, OTP_LIFETIME_MS, requestIp, validArcoCode,
} from "~/server/domain/clinic-legal/identity";
import {
  getProcessorAccess, PROCESSOR_VERSION, processorDocument, requireProcessorAgreement,
} from "~/server/domain/clinic-legal/processor";
import { publishedPrivacyHref } from "~/server/domain/clinic-legal/notice";
import { claimLegalQuota } from "~/server/domain/clinic-legal/rate-limit";
import { resolveClinicalActor } from "~/server/domain/clinical/access";
import { generateClinicalExport } from "~/server/domain/clinical/export";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";

const manager = protectedProcedure.use(async ({ ctx, next }) => {
  const workspace = await ctx.getWorkspace();
  if (!workspace || !["OWNER", "ADMIN"].includes(workspace.membershipRole)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Solo el propietario o administrador puede gestionar privacidad." });
  }
  return next({ ctx: { workspace } });
});
const slug = z.string().min(1).max(180);
const id = z.string().cuid();
const intake = z.object({
  clinicSlug: slug,
  right: z.enum(["ACCESS", "RECTIFICATION", "CANCELLATION", "OPPOSITION", "REVOCATION"]),
  details: z.string().trim().min(10).max(4000),
});

const arcoSelect = {
  id: true, right: true, status: true, receivedAt: true, responseDueAt: true,
  respondedAt: true, fulfillDueAt: true, fulfilledAt: true, response: true,
} satisfies Prisma.ClinicArcoRequestSelect;

/** Checks for attached exports without loading the PDF bytes. */
async function withExportFlag<T extends { id: string }>(db: PrismaClient, requests: T[]) {
  const attached = requests.length ? await db.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "ClinicArcoRequest"
    WHERE "id" IN (${Prisma.join(requests.map(({ id }) => id))}) AND "exportPdf" IS NOT NULL
  ` : [];
  return requests.map((request) => ({ ...request, hasExport: attached.some((item) => item.id === request.id) }));
}

const conflicts = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export const clinicLegalRouter = createTRPCRouter({
  /** Link to the responsible clinic's notice for booking pages and appointment confirmations. */
  bookingNotice: publicProcedure
    .input(z.object({ doctorId: id, clinicId: id.nullish() }))
    .query(async ({ ctx, input }) => {
      if (input.clinicId) {
        const href = await publishedPrivacyHref(ctx.db, input.clinicId);
        if (href) return href;
      }
      const doctor = await ctx.db.doctor.findFirst({
        where: {
          id: input.doctorId,
          ...bookableDoctorScope(sessionPatientUserId(ctx.session)),
        },
        select: { clinicId: true },
      });
      return publishedPrivacyHref(ctx.db, doctor?.clinicId);
    }),

  publicChannels: publicProcedure.query(() => arcoChannels()),

  configuration: manager.query(async ({ ctx }) => {
    const { clinicId, clinic, membershipRole } = ctx.workspace;
    const [notice, location, owner, contract, versions] = await Promise.all([
      ctx.db.clinicPrivacyNotice.findFirst({ where: { clinicId }, orderBy: { version: "desc" } }),
      ctx.db.clinicLocation.findFirst({ where: { clinicId, isActive: true, address: { not: null } }, orderBy: { createdAt: "asc" }, select: { address: true } }),
      ctx.db.clinicMember.findFirst({ where: { clinicId, role: "OWNER" }, orderBy: { createdAt: "asc" }, select: { user: { select: { email: true } } } }),
      getProcessorAccess(ctx.db, clinicId),
      ctx.db.clinicProcessorAcceptance.findMany({
        where: { clinicId }, orderBy: { acceptedAt: "desc" }, select: { version: true, acceptedAt: true },
      }),
    ]);
    return {
      clinicId, slug: clinic.slug, isOwner: membershipRole === "OWNER",
      notice: notice ? { version: notice.version, publishedAt: notice.publishedAt, fields: privacyNoticeSchema.parse(notice.sections) } : null,
      template: clinicPrivacyTemplate(clinic.name, location?.address ?? "", owner?.user.email ?? ""),
      contract: { ...contract, versions, version: PROCESSOR_VERSION, document: processorDocument(clinic.name) },
    };
  }),

  publishNotice: manager.input(z.object({
    clinicId: id, previousVersion: z.number().int().nonnegative(), fields: privacyNoticeSchema,
    reviewed: z.literal(true),
  })).mutation(async ({ ctx, input }) => {
    const clinicId = ctx.workspace.clinicId;
    if (clinicId !== input.clinicId) throw new TRPCError({ code: "CONFLICT", message: "El consultorio seleccionado cambió." });
    try {
      return await ctx.db.clinicPrivacyNotice.create({
        data: {
          clinicId, version: input.previousVersion + 1, sections: input.fields,
          publishedBy: ctx.session.user.id,
        },
        select: { version: true },
      });
    } catch (error) {
      if (conflicts(error)) throw new TRPCError({ code: "CONFLICT", message: "Ya se publicó otra versión. Actualiza la página antes de editar." });
      throw new TRPCError({ code: "BAD_REQUEST", message: "No se pudo publicar el aviso." });
    }
  }),

  acceptContract: manager.input(z.object({
    clinicId: id, version: z.string().max(30), document: z.string().max(10_000), accepted: z.literal(true),
  })).mutation(async ({ ctx, input }) => {
    if (ctx.workspace.membershipRole !== "OWNER") throw new TRPCError({ code: "FORBIDDEN" });
    const { clinicId, clinic } = ctx.workspace;
    const document = processorDocument(clinic.name);
    if (input.clinicId !== clinicId || input.version !== PROCESSOR_VERSION || input.document !== document) {
      throw new TRPCError({ code: "CONFLICT", message: "El contrato cambió. Vuelve a consultar el texto." });
    }
    const ip = requestIp(ctx.headers) ?? (env.NODE_ENV === "development" ? "127.0.0.1" : null);
    if (!ip) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No se pudo identificar la dirección IP de la aceptación." });
    return ctx.db.clinicProcessorAcceptance.upsert({
      where: { clinicId_version: { clinicId, version: PROCESSOR_VERSION } },
      create: { clinicId, version: PROCESSOR_VERSION, document, ip, acceptedBy: ctx.session.user.id },
      update: {},
      select: { version: true, acceptedAt: true },
    });
  }),

  sendArcoCode: publicProcedure.input(z.object({
    clinicSlug: slug, email: z.string().email().max(254).optional(), phone: z.string().max(30).optional(),
  })).mutation(async ({ ctx, input }) => {
    const channels = arcoChannels();
    const secret = env.ARCO_OTP_SECRET;
    const phone = input.phone ? normalizeVoicePhone(input.phone) : null;
    const contact = input.email?.toLowerCase() ?? phone;
    if (!secret || !contact || (input.email ? !channels.email : !channels.phone)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "El medio de verificación no está disponible." });
    }
    const clinic = await ctx.db.clinic.findUnique({
      where: { slug: input.clinicSlug, privacyNotices: { some: {} } },
      select: { id: true },
    });
    if (!clinic) throw new TRPCError({ code: "NOT_FOUND" });
    const sender = arcoDigest(secret, requestIp(ctx.headers) ?? "unknown");
    const recipient = arcoDigest(secret, contact);
    const hour = 3_600_000;
    const withinLimit = await claimLegalQuota(ctx.db, "arco-send", 120, hour) &&
      await claimLegalQuota(ctx.db, `arco-sender:${sender}`, 12, hour) &&
      await claimLegalQuota(ctx.db, `arco-recipient:${recipient}`, 3, hour);
    if (!withinLimit) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Espera antes de solicitar otro código." });

    const challengeId = randomUUID();
    const code = newArcoCode();
    await ctx.db.clinicArcoChallenge.create({
      data: { id: challengeId, clinicId: clinic.id, contact, codeHash: arcoDigest(secret, challengeId, code), expiresAt: new Date(Date.now() + OTP_LIFETIME_MS) },
    });
    try {
      await deliverArcoCode(contact, challengeId, code);
    } catch {
      await ctx.db.clinicArcoChallenge.deleteMany({ where: { id: challengeId } });
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No se pudo enviar el código. Intenta más tarde." });
    }
    return { challengeId };
  }),

  submitPublicArco: publicProcedure.input(intake.extend({
    requester: z.string().trim().min(2).max(160),
    challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/),
  })).mutation(async ({ ctx, input }) => {
    const secret = env.ARCO_OTP_SECRET;
    if (!secret) throw new TRPCError({ code: "PRECONDITION_FAILED" });
    const result = await ctx.db.$transaction(async (tx) => {
      const now = new Date();
      const available = {
        id: input.challengeId, clinic: { slug: input.clinicSlug },
        expiresAt: { gt: now }, attempts: { lt: OTP_ATTEMPTS },
      };
      const claimed = await tx.clinicArcoChallenge.updateMany({ where: available, data: { attempts: { increment: 1 } } });
      if (!claimed.count) return null;
      const challenge = await tx.clinicArcoChallenge.findUniqueOrThrow({
        where: { id: input.challengeId },
        include: { clinic: { select: { timezone: true } } },
      });
      if (!validArcoCode(secret, challenge.id, input.code, challenge.codeHash)) return null;
      await tx.clinicArcoChallenge.delete({ where: { id: challenge.id } });
      return tx.clinicArcoRequest.create({
        data: {
          clinicId: challenge.clinicId, contact: challenge.contact, requester: input.requester,
          right: input.right, details: input.details, receivedAt: now,
          responseDueAt: arcoResponseDue(now, challenge.clinic.timezone),
        },
        select: { id: true, responseDueAt: true },
      });
    });
    if (!result) throw new TRPCError({ code: "BAD_REQUEST", message: "El código no es válido o caducó." });
    return result;
  }),

  portal: protectedProcedure.query(async ({ ctx }) => {
    const access = await patientArcoAccess(ctx.db, ctx.session.user.id, ctx.session.user.role);
    const [notices, requests] = await Promise.all([
      ctx.db.clinicPrivacyNotice.findMany({
        where: { clinicId: { in: access.map((item) => item.clinicId) } },
        distinct: ["clinicId"], select: { clinicId: true },
      }),
      ctx.db.clinicArcoRequest.findMany({
        where: { requestedBy: ctx.session.user.id },
        orderBy: { receivedAt: "desc" }, take: 100,
        select: { ...arcoSelect, clinic: { select: { name: true } } },
      }),
    ]);
    return {
      clinics: access.filter((item, index) => access.findIndex((other) => other.clinicId === item.clinicId) === index)
        .map(({ clinicId, clinic }) => ({ ...clinic, published: notices.some((item) => item.clinicId === clinicId) })),
      requests: await withExportFlag(ctx.db, requests),
    };
  }),

  submitPortalArco: protectedProcedure.input(intake).mutation(async ({ ctx, input }) => {
    const access = await patientArcoAccess(ctx.db, ctx.session.user.id, ctx.session.user.role, input.clinicSlug);
    if (access.length !== 1) throw new TRPCError({ code: "FORBIDDEN", message: "Contacta al consultorio para confirmar a qué expediente corresponde tu solicitud." });
    const [scope] = access;
    const now = new Date();
    return ctx.db.clinicArcoRequest.create({
      data: {
        clinicId: scope!.clinicId, patientId: scope!.patientId, requestedBy: ctx.session.user.id,
        requester: ctx.session.user.name ?? "Paciente", right: input.right, details: input.details,
        receivedAt: now, responseDueAt: arcoResponseDue(now, scope!.clinic.timezone),
      },
      select: { id: true, responseDueAt: true },
    });
  }),

  arcoAlerts: protectedProcedure.query(async ({ ctx }) => {
    const workspace = await ctx.getWorkspace();
    if (!workspace || !["OWNER", "ADMIN"].includes(workspace.membershipRole)) return 0;
    const today = localDate(new Date(), workspace.clinic.timezone);
    const threshold = addBusinessDays(today, 3, extraNonbusinessDates());
    return ctx.db.clinicArcoRequest.count({
      where: {
        clinicId: workspace.clinicId,
        OR: [
          { status: { in: ["RECEIVED", "IN_REVIEW"] }, responseDueAt: { lte: threshold } },
          { status: "APPROVED", fulfillDueAt: { lte: threshold } },
        ],
      },
    });
  }),

  inbox: manager.input(z.object({ page: z.number().int().min(1).max(10_000) })).query(async ({ ctx, input }) => {
    const { clinicId, clinic } = ctx.workspace;
    const today = localDate(new Date(), clinic.timezone);
    const extras = extraNonbusinessDates();
    const [total, requests] = await Promise.all([
      ctx.db.clinicArcoRequest.count({ where: { clinicId } }),
      ctx.db.clinicArcoRequest.findMany({
        where: { clinicId },
        orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
        skip: (input.page - 1) * 25, take: 25,
        select: { ...arcoSelect, patientId: true, requestedBy: true, requester: true, contact: true, details: true },
      }),
    ]);
    return { total, requests: (await withExportFlag(ctx.db, requests)).map((request) => {
      const due = request.status === "APPROVED" ? request.fulfillDueAt :
        request.status === "RECEIVED" || request.status === "IN_REVIEW" ? request.responseDueAt : null;
      return { ...request, alert: due ? deadlineAlert(due, today, extras) : null };
    }) };
  }),

  transitionArco: manager.input(z.object({
    clinicId: id, id, status: z.enum(["IN_REVIEW", "APPROVED", "DENIED", "FULFILLED"]),
    response: z.string().trim().max(8000).optional(), communicated: z.boolean().optional(),
    attachExport: z.boolean().optional(), publicPatientId: id.optional(), identityChecked: z.boolean().optional(),
  })).mutation(async ({ ctx, input }) => {
    const { clinicId, clinic } = ctx.workspace;
    if (clinicId !== input.clinicId) throw new TRPCError({ code: "CONFLICT", message: "El consultorio seleccionado cambió." });
    const request = await ctx.db.clinicArcoRequest.findUnique({
      where: { id: input.id, clinicId },
      select: { id: true, right: true, status: true, patientId: true, requestedBy: true },
    });
    if (!request) throw new TRPCError({ code: "NOT_FOUND" });
    if (!request.requestedBy && input.status !== "IN_REVIEW" && !input.communicated) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Confirma que comunicaste la decisión o el cumplimiento al solicitante." });
    }
    let change;
    try {
      change = arcoTransition({
        current: request.status, next: input.status, response: input.response,
        right: request.right, now: new Date(), timeZone: clinic.timezone,
      });
    } catch (error) {
      throw new TRPCError({ code: "BAD_REQUEST", message: (error as Error).message });
    }
    let exportPdf: Uint8Array<ArrayBuffer> | undefined;
    let patientId = request.patientId;
    if (input.attachExport) {
      if (request.right !== "ACCESS" || input.status !== "APPROVED" || !input.identityChecked) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Confirma la identidad del titular antes de adjuntar el expediente a una respuesta procedente de acceso." });
      }
      await requireProcessorAgreement(ctx.db, clinicId);
      patientId ??= input.publicPatientId ?? null;
      const actor = await resolveClinicalActor({ db: ctx.db, userId: ctx.session.user.id, role: ctx.session.user.role, workspace: ctx.workspace });
      if (!actor || !patientId) throw new TRPCError({ code: "FORBIDDEN", message: "Selecciona un expediente al que tengas acceso clínico." });
      if (!(await claimLegalQuota(ctx.db, `arco-export:${actor.userId}`, 10, 60_000))) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Espera antes de preparar otra exportación." });
      }
      try {
        exportPdf = new Uint8Array((await generateClinicalExport(ctx.db, actor, patientId)).body);
      } catch {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No se pudo preparar el expediente con tu acceso clínico." });
      }
    }
    await ctx.db.$transaction(async (tx) => {
      const updated = await tx.clinicArcoRequest.updateMany({
        where: { id: request.id, clinicId, status: request.status },
        data: { ...change, ...(exportPdf && { exportPdf, patientId }) },
      });
      if (!updated.count) throw new TRPCError({ code: "CONFLICT", message: "La solicitud ya cambió de estado." });
      await tx.clinicalAuditEvent.create({
        data: {
          clinicId, actorUserId: ctx.session.user.id, resourceType: "ARCO_REQUEST",
          resourceId: request.id, action: `ARCO_${input.status}`,
          metadata: { previousStatus: request.status, attachedExport: Boolean(exportPdf) },
        },
      });
    });
    return { status: input.status };
  }),
});

