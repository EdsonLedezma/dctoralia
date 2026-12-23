import type { Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { doctorVerificationRouter } from "~/server/api/routers/doctor-verification";
import { createCallerFactory, createTRPCContext } from "~/server/api/trpc";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  user: { findUnique: vi.fn() },
  doctor: { findMany: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("~/server/auth", () => ({ auth: mocks.auth }));
vi.mock("~/server/db", () => ({
  db: { user: mocks.user, doctor: mocks.doctor },
}));
vi.mock("~/server/observability/server", () => ({ captureException: vi.fn() }));
vi.mock("~/env", () => ({ env: {} }));

const createCaller = createCallerFactory(doctorVerificationRouter);
const input = {
  doctorId: "cl123456789012345678901234",
  license: "123456",
  decision: "REJECTED" as const,
};

async function callerFor(role?: Role) {
  mocks.auth.mockResolvedValue(
    role ? { user: { id: "reviewer", role } } : null,
  );
  return createCaller(await createTRPCContext({ headers: new Headers() }));
}

describe("access to the license review queue", () => {
  beforeEach(() => vi.resetAllMocks());

  it("blocks anonymous users, doctors and patients before reading the queue", async () => {
    await expect((await callerFor()).listPending()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    for (const role of ["DOCTOR", "PATIENT"] as const) {
      const caller = await callerFor(role);
      await expect(caller.listPending()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(caller.review(input)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
    expect(mocks.doctor.findMany).not.toHaveBeenCalled();
    expect(mocks.doctor.updateMany).not.toHaveBeenCalled();
  });

  it("requires the administrator role to still exist in the database", async () => {
    const caller = await callerFor("ADMIN");
    mocks.user.findUnique.mockResolvedValueOnce(null);
    await expect(caller.review(input)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    mocks.user.findUnique.mockResolvedValue({ id: "reviewer" });
    mocks.doctor.findMany.mockResolvedValue([]);
    mocks.doctor.updateMany.mockResolvedValue({ count: 1 });

    await expect(caller.listPending()).resolves.toEqual([]);
    expect(mocks.doctor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { licenseVerificationStatus: "PENDING" },
      }),
    );
    await expect(caller.review(input)).resolves.toEqual({ status: "REJECTED" });
  });
});
