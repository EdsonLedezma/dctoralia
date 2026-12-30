import type { Prisma } from "@prisma/client";
import { accountPatientScope } from "./relationship";

const patientProfileSelect = {
  bloodType: true,
  allergies: true,
  medications: true,
  chronicDiseases: true,
  surgeries: true,
  immunizations: true,
  height: true,
  weight: true,
  emergencyName: true,
  emergencyPhone: true,
  emergencyRelation: true,
  insuranceProvider: true,
  insuranceNumber: true,
  notes: true,
  lastUpdated: true,
} satisfies Prisma.MedicalHistorySelect;

type PatientProfile = Prisma.MedicalHistoryGetPayload<{
  select: typeof patientProfileSelect;
}>;

/**
 * The health profile that the person fills in. It belongs to their account, so
 * every ficha linked to it shows the same one. Clinics read it by default; the
 * patient can hide it from one of them. Callers must first check that the
 * doctor treats this patient.
 */
export async function readPatientProfile(
  db: Pick<
    Prisma.TransactionClient,
    "patient" | "medicalHistory" | "medicalHistoryConsent"
  >,
  { patientId, clinicId }: { patientId: string; clinicId: string },
): Promise<{ hidden: boolean; profile: PatientProfile | null }> {
  const ficha = await db.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: {
      userId: true,
      accountLink: {
        select: {
          active: true,
          userId: true,
          user: { select: { patient: { select: { id: true } } } },
        },
      },
    },
  });
  const account = ficha.accountLink?.active ? ficha.accountLink : null;
  const revoked = await db.medicalHistoryConsent.findFirst({
    where: {
      clinicId,
      status: "REVOKED",
      patient: accountPatientScope(account?.userId ?? ficha.userId),
    },
    select: { id: true },
  });
  if (revoked) return { hidden: true, profile: null };
  return {
    hidden: false,
    profile: await db.medicalHistory.findUnique({
      where: { patientId: account?.user.patient?.id ?? patientId },
      select: patientProfileSelect,
    }),
  };
}

/** Clinics that hold any ficha of this account. */
export function accountClinicScope(userId: string): Prisma.ClinicWhereInput {
  const patient = accountPatientScope(userId);
  return {
    OR: [
      { patientMemberships: { some: { patient, status: "ACTIVE" } } },
      { patients: { some: patient } },
      { appointments: { some: { patient } } },
    ],
  };
}
