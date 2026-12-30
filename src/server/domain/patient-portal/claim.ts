import type { PrismaClient } from "@prisma/client";
import { LEGAL_VERSION } from "~/lib/legal/company";
import { serializableWithRetry } from "~/server/domain/account/serializable";
import { portalTokenHash, portalTokenValid } from "./token";

type Invitation = NonNullable<Awaited<ReturnType<typeof findInvitation>>>;

function findInvitation(db: PrismaClient, token: string) {
  return db.patientPortalInvitation.findUnique({
    where: { tokenHash: portalTokenHash(token) },
    include: {
      patient: {
        select: { userId: true, user: { select: { isGuest: true } } },
      },
    },
  });
}

/** Validates the link and spends one of its attempts, whatever happens next. */
export async function openInvitationAttempt(
  db: PrismaClient,
  token: string,
): Promise<
  | { status: "OPEN"; invitation: Invitation }
  | { status: "INVALID" | "LIMITED"; invitation?: undefined }
> {
  const invitation = await findInvitation(db, token);
  if (
    !invitation ||
    !portalTokenValid(invitation.expiresAt, invitation.consumedAt) ||
    !invitation.patient.user.isGuest
  )
    return { status: "INVALID" };
  const attempt = await db.patientPortalInvitation.updateMany({
    where: {
      id: invitation.id,
      claimAttempts: { lt: 8 },
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { claimAttempts: { increment: 1 } },
  });
  return attempt.count ? { status: "OPEN", invitation } : { status: "LIMITED" };
}

/**
 * Consumes the invitation and joins its ficha to one account: an existing one
 * (already authenticated by the caller) or the ficha's own user, activated here.
 */
export async function claimInvitation(
  db: PrismaClient,
  invitation: Invitation,
  owner:
    | { accountUserId: string }
    | { activate: { email: string; phone: string; passwordHash: string } },
) {
  const { patientId, doctorId, clinicId } = invitation;
  await serializableWithRetry(db, async (tx) => {
    const consumed = await tx.patientPortalInvitation.updateMany({
      where: {
        id: invitation.id,
        tokenHash: invitation.tokenHash,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) throw new Error("INVITATION_USED");

    const userId =
      "accountUserId" in owner
        ? owner.accountUserId
        : invitation.patient.userId;
    if ("activate" in owner) {
      const { email, phone, passwordHash } = owner.activate;
      // Old imports stored the contact email on the guest user. It never
      // identified an account, so it must not block the person who owns it.
      const holder = await tx.user.findFirst({
        where: { email, isGuest: true, id: { not: userId } },
        select: { id: true },
      });
      if (holder) {
        await tx.patient.updateMany({
          where: { userId: holder.id, contactEmail: null },
          data: { contactEmail: email },
        });
        await tx.user.update({
          where: { id: holder.id, isGuest: true },
          data: { email: null },
        });
      }
      const activated = await tx.user.updateMany({
        where: { id: userId, isGuest: true, password: null },
        data: {
          email,
          password: passwordHash,
          // Password recovery goes to this number: it is the one the person
          // typed, never the one the clinic had for them.
          phone,
          isGuest: false,
          termsVersion: LEGAL_VERSION,
          termsAcceptedAt: new Date(),
        },
      });
      if (activated.count !== 1) throw new Error("ACCOUNT_CHANGED");
    }

    const link = await tx.patientAccountLink.upsert({
      where: { patientId },
      update: {},
      create: { patientId, userId, active: true },
      select: { userId: true, active: true },
    });
    if (!link.active || link.userId !== userId)
      throw new Error("ACCOUNT_CHANGED");
    await tx.patientPortalAccess.upsert({
      where: { patientId_doctorId: { patientId, doctorId } },
      update: { active: true },
      create: { patientId, doctorId, clinicId, active: true },
    });
    await tx.patientPortalAccess.updateMany({
      where: { patientId },
      data: { active: true },
    });
    await tx.patientPortalInvitation.updateMany({
      where: { patientId, consumedAt: null },
      data: { consumedAt: new Date() },
    });
  });
}
