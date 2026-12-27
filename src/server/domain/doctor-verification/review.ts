import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

export const licenseReviewInput = z.object({
  doctorId: z.string().cuid(),
  license: z.string().min(1),
  decision: z.enum(["VERIFIED", "REJECTED"]),
  note: z.string().trim().max(500).optional(),
});

export async function reviewDoctorLicense(
  db: Pick<PrismaClient, "doctor">,
  reviewerId: string,
  input: z.infer<typeof licenseReviewInput>,
) {
  const result = await db.doctor.updateMany({
    where: {
      id: input.doctorId,
      license: input.license,
      licenseVerificationStatus: "PENDING",
    },
    data: {
      licenseVerificationStatus: input.decision,
      licenseReviewedAt: new Date(),
      licenseReviewedById: reviewerId,
      licenseReviewNote: input.note || null,
    },
  });
  return result.count === 1;
}
