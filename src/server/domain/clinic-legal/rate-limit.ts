import type { PrismaClient } from "@prisma/client";

/** Shared across instances. An atomic increment avoids exceeding a bucket on concurrent requests. */
export async function claimLegalQuota(
  db: Pick<PrismaClient, "legalRateLimit">,
  scope: string,
  limit: number,
  periodMs: number,
  now = Date.now(),
) {
  const window = Math.floor(now / periodMs);
  const key = `${scope}:${window}`;
  const bucket = await db.legalRateLimit.upsert({
    where: { key },
    create: { key, expiresAt: new Date((window + 1) * periodMs) },
    update: { count: { increment: 1 } },
    select: { count: true },
  });
  return bucket.count <= limit;
}

