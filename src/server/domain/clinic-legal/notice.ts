import type { PrismaClient } from "@prisma/client";
import { clinicPrivacyHref } from "~/lib/legal/clinic-privacy";

export async function publishedPrivacyHref(db: Pick<PrismaClient, "clinicPrivacyNotice">, clinicId?: string | null) {
  if (!clinicId) return null;
  const notice = await db.clinicPrivacyNotice.findFirst({
    where: { clinicId },
    select: { clinic: { select: { slug: true } } },
  });
  return notice ? clinicPrivacyHref(notice.clinic.slug) : null;
}
