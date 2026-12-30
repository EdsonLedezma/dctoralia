import type { Prisma } from "@prisma/client";

/**
 * Doctor and patient both complete the basic history. A clinic reads it whole
 * when the patient granted it, or when the ficha belongs to that clinic alone.
 * Otherwise (shared ficha without permission, or revoked) the doctor may add
 * data but does not see what other clinics or the patient recorded.
 */
export type MedicalHistoryAccess = "FULL" | "ADD_ONLY";

export async function medicalHistoryAccess(
  db: Pick<
    Prisma.TransactionClient,
    "medicalHistoryConsent" | "clinicPatient" | "appointment"
  >,
  { patientId, clinicId }: { patientId: string; clinicId: string },
): Promise<MedicalHistoryAccess> {
  const consent = await db.medicalHistoryConsent.findUnique({
    where: { patientId_clinicId: { patientId, clinicId } },
    select: { status: true },
  });
  if (consent) return consent.status === "GRANTED" ? "FULL" : "ADD_ONLY";
  const otherClinic = { patientId, clinicId: { not: clinicId } };
  const [membership, appointment] = await Promise.all([
    db.clinicPatient.findFirst({ where: otherClinic, select: { id: true } }),
    db.appointment.findFirst({ where: otherClinic, select: { id: true } }),
  ]);
  return membership || appointment ? "ADD_ONLY" : "FULL";
}
