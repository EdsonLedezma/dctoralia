import type { Prisma } from "@prisma/client";

export const whatsappPurposes = [
  "APPOINTMENT_CONFIRMATION",
  "APPOINTMENT_REMINDER",
  "PORTAL_INVITATION",
] as const;

/** The staff member states that this person agreed to WhatsApp messages. */
export async function recordWhatsappConsent(
  tx: Prisma.TransactionClient,
  { patientId, clinicId }: { patientId: string; clinicId: string },
) {
  const consentedAt = new Date();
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
