import type { Prisma } from "@prisma/client";
import { accountPatientScope } from "./relationship";

export const whatsappPurposes = [
  "APPOINTMENT_CONFIRMATION",
  "APPOINTMENT_REMINDER",
  "PORTAL_INVITATION",
] as const;

type ClinicFicha = { patientId: string; clinicId: string };

/** Records a first consent. An earlier opt-out always stays as it is. */
export async function addWhatsappConsent(
  tx: Prisma.TransactionClient,
  { patientId, clinicId }: ClinicFicha,
  consentedAt = new Date(),
) {
  await tx.patientMessageConsent.createMany({
    data: whatsappPurposes.map((purpose) => ({
      patientId,
      clinicId,
      channel: "WHATSAPP" as const,
      purpose,
      consentedAt,
    })),
    skipDuplicates: true,
  });
}

/** The staff member states that this person agreed to WhatsApp messages. */
export async function recordWhatsappConsent(
  tx: Prisma.TransactionClient,
  { patientId, clinicId }: ClinicFicha,
) {
  const consentedAt = new Date();
  await addWhatsappConsent(tx, { patientId, clinicId }, consentedAt);
  // Someone with an account manages their own preferences: staff cannot undo an opt-out.
  await tx.patientMessageConsent.updateMany({
    where: {
      patientId,
      clinicId,
      channel: "WHATSAPP",
      purpose: { in: [...whatsappPurposes] },
      OR: [{ consentedAt: null }, { revokedAt: { not: null } }],
      patient: {
        user: { isGuest: true },
        OR: [{ accountLink: null }, { accountLink: { active: false } }],
      },
    },
    data: { consentedAt, revokedAt: null },
  });
}

/** Fichas that a clinic may write to. */
export function clinicFichaScope(clinicId: string): Prisma.PatientWhereInput {
  return {
    OR: [
      { clinicMemberships: { some: { clinicId, status: "ACTIVE" } } },
      { clinicId },
      { appointments: { some: { clinicId } } },
      { waitlistEntries: { some: { clinicId } } },
    ],
  };
}

/** Clinics that may write to any ficha of this account. */
export function accountMessagingClinicScope(
  userId: string,
): Prisma.ClinicWhereInput {
  const patient = accountPatientScope(userId);
  return {
    OR: [
      { patientMemberships: { some: { patient, status: "ACTIVE" } } },
      { patients: { some: patient } },
      { appointments: { some: { patient } } },
      { waitlistEntries: { some: { patient } } },
    ],
  };
}
