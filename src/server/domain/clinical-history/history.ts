import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";

import {
  patientClinicalScope,
  type ClinicalActor,
} from "~/server/domain/clinical/access";
import { recordClinicalRead } from "~/server/domain/clinical/audit";

const clinicalText = z.string().trim().max(12_000);

export const saveClinicalHistoryInput = z
  .object({
    patientId: z.string().cuid(),
    version: z.number().int().nonnegative(),
    familyHistory: clinicalText,
    pathologicalHistory: clinicalText,
    nonPathologicalHistory: clinicalText,
    gynecologicHistory: clinicalText.nullable(),
    presentIllness: clinicalText,
    reviewOfSystems: clinicalText,
    physicalExamination: clinicalText,
  })
  .refine(
    ({ patientId: _patientId, version: _version, ...fields }) =>
      Object.values(fields).some(Boolean),
    { message: "Registra al menos un apartado de la historia clínica." },
  );

export async function readClinicalHistory(
  db: PrismaClient,
  actor: ClinicalActor,
  patientId: string,
) {
  const patient = await db.patient.findFirst({
    where: { id: patientId, ...patientClinicalScope(actor) },
    select: { id: true },
  });
  if (!patient) return null;
  const history = await db.clinicalHistory.findUnique({
    where: { clinicId_patientId: { clinicId: actor.clinicId, patientId } },
    include: { updatedBy: { select: { name: true } } },
  });
  if (history)
    await recordClinicalRead(db, actor, {
      resourceType: "CLINICAL_HISTORY",
      resourceId: history.id,
      patientId,
    });
  return { history };
}

export async function saveClinicalHistory(
  db: PrismaClient,
  actor: ClinicalActor,
  { patientId, version, ...fields }: z.infer<typeof saveClinicalHistoryInput>,
) {
  const clinicId = actor.clinicId;
  const data = {
    ...fields,
    gynecologicHistory: fields.gynecologicHistory || null,
    updatedByUserId: actor.userId,
  };
  try {
    return await db.$transaction(async (tx) => {
      const patient = await tx.patient.findFirst({
        where: { id: patientId, ...patientClinicalScope(actor) },
        select: { id: true },
      });
      if (!patient) return { status: "missing" } as const;
      const key = { clinicId, patientId };
      if (version) {
        const result = await tx.clinicalHistory.updateMany({
          where: { ...key, version },
          data: { ...data, version: { increment: 1 } },
        });
        if (result.count !== 1) return { status: "conflict" } as const;
      } else {
        await tx.clinicalHistory.create({ data: { ...key, ...data } });
      }
      const history = await tx.clinicalHistory.findUniqueOrThrow({
        where: { clinicId_patientId: key },
        include: { updatedBy: { select: { name: true } } },
      });
      await tx.clinicalAuditEvent.create({
        data: {
          clinicId,
          patientId,
          actorUserId: actor.userId,
          resourceType: "CLINICAL_HISTORY",
          resourceId: history.id,
          action: version
            ? "CLINICAL_HISTORY_UPDATED"
            : "CLINICAL_HISTORY_CREATED",
          metadata: { version: history.version },
        },
      });
      return { status: "saved", history } as const;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return { status: "conflict" } as const;
    throw error;
  }
}
