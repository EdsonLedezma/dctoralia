import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { env } from "~/env";
import { signatureFileMaxBytes } from "~/lib/document-signatures";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { resolveClinicalActor } from "~/server/domain/clinical/access";
import { loadSignableDocument } from "~/server/domain/document-signatures/canonical";
import {
  assertSignerMatches,
  documentSignatureAlgorithm,
  SignatureVerificationError,
  verifyDocumentSignature,
  verifySatChain,
} from "~/server/domain/document-signatures/verification";

const documentReference = z.object({
  type: z.enum(["RECETA", "NOTA", "ORDEN"]),
  documentId: z.string().min(1).max(64),
});

const signingProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const actor = await resolveClinicalActor({
    db: ctx.db,
    userId: ctx.session.user.id,
    role: ctx.session.user.role,
    workspace: await ctx.getWorkspace(),
  });
  if (!actor)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Acceso clínico requerido.",
    });
  return next({ ctx: { actor } });
});

function requireSignable(
  document: Awaited<ReturnType<typeof loadSignableDocument>>,
) {
  if (!document)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "El documento clínico firmado no está disponible.",
    });
  if (document.voided)
    throw new TRPCError({
      code: "CONFLICT",
      message: "La receta está anulada.",
    });
  return document;
}

export const documentSignaturesRouter = createTRPCRouter({
  prepare: signingProcedure
    .input(documentReference)
    .mutation(async ({ ctx, input }) => {
      const { clinicId, doctorId } = ctx.actor;
      const document = requireSignable(
        await loadSignableDocument(ctx.db, { ...input, clinicId, doctorId }),
      );
      const doctor = await ctx.db.doctorProfessionalProfile.findUnique({
        where: { doctorId },
        select: { signatureRfc: true },
      });
      if (!doctor?.signatureRfc) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Captura tu RFC en el perfil profesional para usar la e.firma.",
        });
      }
      return { canonical: document.canonical };
    }),

  sign: signingProcedure
    .input(
      documentReference
        .extend({
          digest: z.string().regex(/^[a-f0-9]{64}$/),
          certificate: z
            .string()
            .max(4 * Math.ceil(signatureFileMaxBytes / 3))
            .base64(),
          signature: z.string().max(2048).base64(),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      const { clinicId, doctorId, userId } = ctx.actor;
      const { type, documentId, signature, certificate, digest } = input;
      const reference = { clinicId, type, documentId };
      try {
        return await ctx.db.$transaction(
          async (tx) => {
            const document = requireSignable(
              await loadSignableDocument(tx, { ...reference, doctorId }),
            );
            const doctor = await tx.doctor.findUnique({
              where: { id: doctorId },
              select: {
                user: { select: { name: true } },
                professionalProfile: { select: { signatureRfc: true } },
              },
            });
            const rfc = doctor?.professionalProfile?.signatureRfc;
            if (!rfc)
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message:
                  "Captura tu RFC en el perfil profesional para usar la e.firma.",
              });

            const signedAt = new Date();
            const identity = verifyDocumentSignature({
              canonical: document.canonical,
              signature,
              certificate,
              digest,
              signedAt,
            });
            assertSignerMatches(identity, { rfc, name: doctor.user.name });
            const verification = await verifySatChain(
              certificate,
              signedAt,
              env.SAT_CA_BUNDLE_PATH,
            );

            const saved = await tx.documentSignature.create({
              data: {
                ...reference,
                signature,
                certificate,
                digest,
                signedAt,
                verification,
                algorithm: documentSignatureAlgorithm,
                rfc: identity.rfc,
                serialNumber: identity.serialNumber,
                signerName: identity.signerName,
              },
              select: { id: true, verification: true },
            });
            await tx.clinicalAuditEvent.create({
              data: {
                clinicId,
                patientId: document.patientId,
                actorUserId: userId,
                resourceType: "DOCUMENT_SIGNATURE",
                resourceId: saved.id,
                action: "DOCUMENT_SIGNED_WITH_EFIRMA",
              },
            });
            return saved;
          },
          { isolationLevel: "Serializable" },
        );
      } catch (error) {
        if (error instanceof SignatureVerificationError) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === "P2002") {
            throw new TRPCError({
              code: "CONFLICT",
              message: "Este documento ya tiene una firma electrónica.",
            });
          }
          if (error.code === "P2034") {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "El documento cambió durante la firma. Actualiza e inténtalo de nuevo.",
            });
          }
        }
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "No se pudo registrar la firma electrónica.",
        });
      }
    }),
});
