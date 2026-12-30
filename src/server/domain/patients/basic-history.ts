import type { BloodType, Prisma, PrismaClient } from "@prisma/client";
import type { ClinicalActor } from "~/server/domain/clinical/access";

const ownHistorySelect = {
  bloodType: true,
  allergies: true,
  medications: true,
  chronicDiseases: true,
  surgeries: true,
  immunizations: true,
  notes: true,
  version: true,
  updatedAt: true,
} satisfies Prisma.DoctorPatientHistorySelect;

export type OwnHistoryValues = {
  bloodType: BloodType | null;
  allergies: string[];
  medications: string[];
  chronicDiseases: string[];
  surgeries: string[];
  immunizations: string[];
  notes: string | null;
};

const ownKey = (actor: ClinicalActor, patientId: string) => ({
  doctorId: actor.doctorId,
  clinicId: actor.clinicId,
  patientId,
});

/** What this doctor keeps about the person. No one else reads it. */
export function readOwnHistory(
  db: Pick<Prisma.TransactionClient, "doctorPatientHistory">,
  actor: ClinicalActor,
  patientId: string,
) {
  return db.doctorPatientHistory.findUnique({
    where: { doctorId_patientId_clinicId: ownKey(actor, patientId) },
    select: ownHistorySelect,
  });
}

/** Version 0 creates it. Returns false when it changed since it was opened. */
export async function saveOwnHistory(
  db: PrismaClient,
  actor: ClinicalActor,
  input: { patientId: string; version: number; values: OwnHistoryValues },
): Promise<boolean> {
  const { patientId, version, values } = input;
  const key = ownKey(actor, patientId);
  const data = { ...values, updatedByUserId: actor.userId };
  return db.$transaction(async (tx) => {
    const { count } = version
      ? await tx.doctorPatientHistory.updateMany({
          where: { ...key, version },
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.doctorPatientHistory.createMany({
          data: { ...key, ...data },
          skipDuplicates: true,
        });
    if (count !== 1) return false;
    await tx.clinicalAuditEvent.create({
      data: {
        clinicId: actor.clinicId,
        patientId,
        actorUserId: actor.userId,
        resourceType: "DOCTOR_PATIENT_HISTORY",
        resourceId: patientId,
        action: "DOCTOR_PATIENT_HISTORY_SAVED",
        metadata: { version: version + 1 },
      },
    });
    return true;
  });
}
