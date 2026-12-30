import type { PrismaClient } from "@prisma/client";
import { serializableWithRetry } from "~/server/domain/account/serializable";
import { enqueueMessage } from "~/server/domain/messaging/outbox";
import {
  newPortalToken,
  portalTokenHash,
} from "~/server/domain/patient-portal/token";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";

const LINK_MINUTES = 30;
/** Per account and hour: a stranger cannot flood someone's WhatsApp. */
const MAX_LINKS_PER_HOUR = 3;

export type PasswordResetOutcome =
  | "QUEUED"
  | "NO_ACCOUNT"
  | "TOO_MANY"
  | "MESSAGING_DISABLED"
  | "PHONE_REQUIRED";

/** The outcome is for server logs only; never return it to the visitor. */
export async function requestPasswordReset(
  db: PrismaClient,
  email: string,
): Promise<PasswordResetOutcome> {
  const { env } = await import("~/env");
  const user = await db.user.findFirst({
    where: { email, isGuest: false, password: { not: null } },
    select: { id: true, name: true, phone: true },
  });
  if (!user) return "NO_ACCOUNT";
  const template = env.SENT_PASSWORD_RESET_TEMPLATE;
  const appUrl = env.APP_URL;
  if (
    !template ||
    !appUrl ||
    env.DEMO_MODE === "true" ||
    env.SENT_ENABLED !== "true" ||
    env.SENT_SANDBOX !== "false"
  )
    return "MESSAGING_DISABLED";
  const phone = normalizeVoicePhone(user.phone ?? "");
  if (!phone) return "PHONE_REQUIRED";

  return serializableWithRetry(db, async (tx) => {
    const now = new Date();
    const recent = await tx.passwordResetToken.count({
      where: {
        userId: user.id,
        createdAt: { gt: new Date(now.getTime() - 60 * 60_000) },
      },
    });
    if (recent >= MAX_LINKS_PER_HOUR) return "TOO_MANY";
    const token = newPortalToken();
    const expiresAt = new Date(now.getTime() + LINK_MINUTES * 60_000);
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, consumedAt: null },
      data: { consumedAt: now },
    });
    const { id } = await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash: portalTokenHash(token), expiresAt },
      select: { id: true },
    });
    const url = new URL("/recuperar/nueva", appUrl);
    url.searchParams.set("token", token);
    await enqueueMessage(tx, {
      channel: "WHATSAPP",
      recipient: phone,
      template,
      payload: { name: user.name, reset_url: url.toString() },
      idempotencyKey: `password-reset:${id}`,
      correlationId: id,
      expiresAt,
      sandbox: false,
    });
    return "QUEUED";
  });
}

/** Sets the password once per link. Returns false when the link is not usable. */
export async function resetPassword(
  db: PrismaClient,
  token: string,
  passwordHash: string,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const now = new Date();
    const tokenHash = portalTokenHash(token);
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        tokenHash,
        consumedAt: null,
        expiresAt: { gt: now },
        user: { isGuest: false },
      },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) return false;
    const { userId } = await tx.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash },
      select: { userId: true },
    });
    await tx.user.update({
      where: { id: userId },
      data: { password: passwordHash },
    });
    await tx.passwordResetToken.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    });
    return true;
  });
}
