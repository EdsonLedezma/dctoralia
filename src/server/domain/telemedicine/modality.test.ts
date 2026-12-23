import { afterEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { getDoctorAvailability } from "../availability/doctor-availability";
import { offeredModalities } from "./modality";

vi.mock("~/env", () => ({ env: process.env }));

const blocks = [
  {
    clinicId: "clinic",
    locationId: null,
    dayOfWeek: 4,
    startTime: "09:00",
    endTime: "12:00",
  },
];
const db = {
  doctor: {
    findFirst: vi.fn().mockResolvedValue({
      clinic: { id: "clinic", timezone: "America/Mexico_City", locations: [] },
      bookingSettings: null,
    }),
  },
  schedule: { findMany: vi.fn().mockResolvedValue(blocks) },
  scheduleException: { findMany: vi.fn().mockResolvedValue([]) },
  appointment: { findMany: vi.fn().mockResolvedValue([]) },
} as unknown as Prisma.TransactionClient;

const query = {
  doctorId: "doctor",
  clinicId: "clinic",
  startDate: "2026-12-24",
  duration: 30,
  candidateTime: "10:00",
  now: new Date("2026-12-23T12:00:00Z"),
};

afterEach(() => vi.unstubAllEnvs());

describe("video service availability", () => {
  it("filters video from offers and returns no video slots without the Daily key", async () => {
    vi.stubEnv("DAILY_API_KEY", "");
    expect(offeredModalities()).toEqual({ modality: "PRESENCIAL" });
    await expect(
      getDoctorAvailability(db, { ...query, modality: "VIDEO" }),
    ).resolves.toEqual([]);
  });

  it("offers a video slot without an address while preserving presencial validation", async () => {
    vi.stubEnv("DAILY_API_KEY", "mock-daily-key");
    expect(offeredModalities()).toEqual({});
    await expect(
      getDoctorAvailability(db, { ...query, modality: "VIDEO" }),
    ).resolves.toMatchObject([
      { time: "10:00", available: true, block: { location: null } },
    ]);
    await expect(
      getDoctorAvailability(db, { ...query, modality: "PRESENCIAL" }),
    ).resolves.toEqual([]);
  });
});
