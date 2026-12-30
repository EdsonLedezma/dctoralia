import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  patientClinicalScope,
  resolveClinicalActor,
} from "~/server/domain/clinical/access";
import { recordClinicalRead } from "~/server/domain/clinical/audit";
import {
  maxImportBytes,
  maxImportRows,
  PatientCsvError,
  validatePatientCsv,
} from "~/server/domain/patients-import/csv";
import {
  importPatients,
  previewPatients,
} from "~/server/domain/patients-import/import-patients";

const clinicalProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const actor = await resolveClinicalActor({
    db: ctx.db,
    userId: ctx.session.user.id,
    role: ctx.session.user.role,
    workspace: await ctx.getWorkspace(),
  });
  if (!actor) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Selecciona un consultorio donde tengas acceso clínico.",
    });
  }
  return next({ ctx: { actor } });
});

const csvInput = z.object({
  clinicId: z.string().min(1),
  csv: z
    .string()
    .min(1)
    .max(maxImportBytes)
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= maxImportBytes,
      "El archivo supera los 2 MB.",
    ),
});

function validatedRows(csv: string, clinicId: string, activeClinicId: string) {
  if (clinicId !== activeClinicId) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Cambiaste de consultorio. Vuelve a revisar el archivo.",
    });
  }
  try {
    return validatePatientCsv(csv);
  } catch (error) {
    if (!(error instanceof PatientCsvError)) throw error;
    throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
  }
}

export const patientsImportRouter = createTRPCRouter({
  preview: clinicalProcedure
    .input(csvInput)
    .mutation(async ({ input, ctx }) => {
      const rows = validatedRows(input.csv, input.clinicId, ctx.actor.clinicId);
      return previewPatients(ctx.db, ctx.actor.clinicId, rows);
    }),

  commit: clinicalProcedure
    .input(
      csvInput.extend({
        approvedRows: z
          .array(z.number().int().min(2))
          .min(1)
          .max(maxImportRows),
        /** The clinic states that these people agreed to WhatsApp messages. */
        contactConsent: z.boolean().default(false),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const rows = validatedRows(input.csv, input.clinicId, ctx.actor.clinicId);
      const approved = new Set(input.approvedRows);
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await ctx.db.$transaction(
            async (tx) => {
              const preview = await previewPatients(
                tx,
                ctx.actor.clinicId,
                rows,
              );
              const imported = await importPatients(
                tx,
                ctx.actor,
                preview.filter(({ row }) => approved.has(row)),
                input.contactConsent,
              );
              return {
                imported,
                skipped: preview
                  .filter(({ errors }) => errors.length)
                  .map(({ row, errors }) => ({ row, errors })),
              };
            },
            { isolationLevel: "Serializable", timeout: 25_000 },
          );
        } catch (error) {
          if (
            !(error instanceof Prisma.PrismaClientKnownRequestError) ||
            !["P2002", "P2034"].includes(error.code)
          )
            throw error;
        }
      }
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "El directorio cambió durante la importación. Revisa el archivo otra vez.",
      });
    }),

  notes: clinicalProcedure
    .input(z.object({ patientId: z.string().min(1) }))
    .query(async ({ input, ctx }) => {
      const membership = await ctx.db.clinicPatient.findFirst({
        where: {
          clinicId: ctx.actor.clinicId,
          patientId: input.patientId,
          status: "ACTIVE",
          importNotes: { not: null },
          patient: patientClinicalScope(ctx.actor),
        },
        select: { importNotes: true },
      });
      if (membership?.importNotes) {
        await recordClinicalRead(ctx.db, ctx.actor, {
          patientId: input.patientId,
          resourceType: "PATIENT_IMPORT_NOTES",
          resourceId: input.patientId,
        });
      }
      return membership?.importNotes ?? null;
    }),
});
