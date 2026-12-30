import type { Prisma } from "@prisma/client";
import { enqueueMessage } from "~/server/domain/messaging/outbox";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";
import { newPortalToken, portalTokenHash } from "./token";

export type PortalInvitationResult =
  | { status: "ACCOUNT_ACTIVE" | "PHONE_REQUIRED" | "APP_URL_REQUIRED" }
  /** Too many links for this ficha; the last one still works. */
  | { status: "TOO_SOON" | "LIMIT_REACHED" }
  /** We cannot deliver it, and only the doctor may hold the link. */
  | { status: "DOCTOR_MUST_SHARE" }
  /** Sent.dm delivers it. */
  | { status: "QUEUED"; expiresAt: Date }
  /** Messaging is off or there is no consent: the doctor shares the link. */
  | { status: "LINK"; expiresAt: Date; url: string; phone: string };

const dayMs = 24 * 60 * 60_000;
const maxInvitationsPerDay = 5;
const minWaitMs = 60_000;

/**
 * Invites a ficha to the portal without needing a signed consultation. Callers
 * must first check that the actor may manage this patient. A new invitation
 * replaces earlier pending ones issued by the same doctor.
 *
 * The link opens the clinical record, so its URL is only returned when the
 * actor is that doctor. Reception and clinic owners can only have it delivered.
 */
export async function issuePortalInvitation(
  tx: Prisma.TransactionClient,
  input: {
    patientId: string;
    doctorId: string;
    clinicId: string;
    actorUserId: string;
  },
): Promise<PortalInvitationResult> {
  const { env } = await import("~/env");
  const { patientId, doctorId, clinicId, actorUserId } = input;
  // Two requests at once must not both pass the limits below.
  await tx.$queryRaw`SELECT "id" FROM "Patient" WHERE "id" = ${patientId} FOR NO KEY UPDATE`;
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
      select: { userId: true, user: { select: { name: true } } },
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

  const template =
    settings?.invitationTemplate ?? env.SENT_PORTAL_INVITATION_TEMPLATE;
  const deliverable =
    consent &&
    template &&
    env.DEMO_MODE !== "true" &&
    env.SENT_ENABLED === "true" &&
    env.SENT_SANDBOX === "false";
  if (!deliverable && doctor.userId !== actorUserId)
    return { status: "DOCTOR_MUST_SHARE" };

  const now = new Date();
  const recent = await tx.patientPortalInvitation.findMany({
    where: { patientId, createdAt: { gt: new Date(now.getTime() - dayMs) } },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  if (recent.length >= maxInvitationsPerDay) return { status: "LIMIT_REACHED" };
  if (recent[0] && now.getTime() - recent[0].createdAt.getTime() < minWaitMs)
    return { status: "TOO_SOON" };

  const token = newPortalToken();
  const tokenHash = portalTokenHash(token);
  const expiresAt = new Date(now.getTime() + dayMs);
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
  if (!deliverable)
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
