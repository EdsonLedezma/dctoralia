import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { licenseReviewInput, reviewDoctorLicense } from "./review";

const input = {
  doctorId: "cl123456789012345678901234",
  license: "123456",
  decision: "VERIFIED" as const,
};

describe("professional license review", () => {
  it("records the decision only for the license that was reviewed and is still pending", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = { doctor: { updateMany } } as unknown as PrismaClient;

    expect(await reviewDoctorLicense(db, "admin", input)).toBe(true);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: input.doctorId,
        license: input.license,
        licenseVerificationStatus: "PENDING",
      },
      data: {
        licenseVerificationStatus: "VERIFIED",
        licenseReviewedAt: expect.any(Date),
        licenseReviewedById: "admin",
        licenseReviewNote: null,
      },
    });
  });

  it("returns a conflict when a competing review or edit won", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const db = { doctor: { updateMany } } as unknown as PrismaClient;
    expect(await reviewDoctorLicense(db, "admin", input)).toBe(false);
  });

  it("accepts rejection notes and rejects invalid decisions and oversize notes", () => {
    const result = licenseReviewInput.parse({
      ...input,
      decision: "REJECTED",
      note: "  La cédula corresponde a otra persona.  ",
    });
    expect(result.note).toBe("La cédula corresponde a otra persona.");
    expect(
      licenseReviewInput.safeParse({ ...input, decision: "PENDING" }).success,
    ).toBe(false);
    expect(
      licenseReviewInput.safeParse({ ...input, note: "x".repeat(501) }).success,
    ).toBe(false);
  });
});
