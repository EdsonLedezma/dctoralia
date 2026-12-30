import type { Prisma } from "@prisma/client";
import { enqueueMessage } from "~/server/domain/messaging/outbox";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";
import { newPortalToken, portalTokenHash } from "./token";

export type PortalInvitationResult =
  | { status: "ACCOUNT_ACTIVE" | "PHONE_REQUIRED" | "APP_URL_REQUIRED" }
  /** Sent.dm delivers it. */
  | { status: "QUEUED"; expiresAt: Date }
  /** Messaging is off or there is no consent: the doctor shares the link. */
  | { status: "LINK"; expiresAt: Date; url: string; phone: string };

/**
 * Invites a ficha to the portal without needing a signed consultation. Callers
 * must first check that the actor may manage this patient. A new invitation
 * replaces earlier pending ones issued by the same doctor.
 */
export async function issuePortalInvitation(
  tx: Prisma.TransactionClient,
  input: { patientId: string; doctorId: string; clinicId: string },
): Promise<PortalInvitationResult> {
  const { env } = await import("~/env");
  const { patientId, doctorId, clinicId } = input;
  const [patient, doctor, settings, consent] = await Promise.all([
    tx.patient.findUniqueOrThrow({
      where: { id: patientId },
      select: {
        phone: true,
        user: { select: { name: true, isGuest: true } },
        accountLink: { select: { active: true } },
      },
    }),
    tx.doctor.findUniqueOrThrow({
      where: { id: doctorId },
      select: { user: { select: { name: true } } },
    }),
    tx.doctorBookingSettings.findUnique({
      where: { doctorId },
      select: { invitationTemplate: true },
    }),
    tx.patientMessageConsent.findFirst({
      where: {
        patientId,
        clinicId,
        channel: "WHATSAPP",
        purpose: "PORTAL_INVITATION",
        consentedAt: { not: null },
        revokedAt: null,
      },
      select: { id: true },
    }),
  ]);
  if (!patient.user.isGuest || patient.accountLink?.active)
    return { status: "ACCOUNT_ACTIVE" };
  const phone = normalizeVoicePhone(patient.phone);
  if (!phone) return { status: "PHONE_REQUIRED" };
  if (!env.APP_URL) return { status: "APP_URL_REQUIRED" };

  const token = newPortalToken();
  const tokenHash = portalTokenHash(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60_000);
  await tx.patientPortalInvitation.updateMany({
    where: { patientId, doctorId, consumedAt: null, expiresAt: { gt: now } },
    data: { expiresAt: now },
  });
  const invitation = await tx.patientPortalInvitation.create({
    data: {
      patientId,
      doctorId,
      clinicId,
      recipientPhone: phone,
      tokenHash,
      expiresAt,
    },
    select: { id: true },
  });
  const url = new URL("/activar", env.APP_URL);
  url.searchParams.set("token", token);
  const template =
    settings?.invitationTemplate ?? env.SENT_PORTAL_INVITATION_TEMPLATE;
  if (
    !consent ||
    !template ||
    env.DEMO_MODE === "true" ||
    env.SENT_ENABLED !== "true" ||
    env.SENT_SANDBOX !== "false"
  )
    return { status: "LINK", expiresAt, url: url.toString(), phone };

  await enqueueMessage(tx, {
    clinicId,
    channel: "WHATSAPP",
    recipient: phone,
    template,
    payload: {
      patient_name: patient.user.name,
      doctor_name: doctor.user.name,
      activation_url: url.toString(),
    },
    idempotencyKey: `portal-invitation:${invitation.id}`,
    correlationId: invitation.id,
    expiresAt,
    sandbox: false,
  });
  return { status: "QUEUED", expiresAt };
}
