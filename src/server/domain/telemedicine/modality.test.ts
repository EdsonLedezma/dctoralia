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
const findExternalBusy = vi.fn().mockResolvedValue([]);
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
  googleCalendarBusyBlock: { findMany: findExternalBusy },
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

  it("blocks video for Google busy time and queries only unexpired payment holds", async () => {
    vi.stubEnv("DAILY_API_KEY", "mock-daily-key");
    vi.stubEnv("GOOGLE_CLIENT_ID", "mock-google-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "mock-google-secret");
    vi.stubEnv("GOOGLE_CALENDAR_TOKEN_KEY", "00".repeat(32));
    vi.stubEnv("APP_URL", "https://dopilot.example");
    findExternalBusy.mockResolvedValueOnce([
      {
        doctorId: "doctor",
        startsAt: new Date("2026-12-24T16:00:00Z"),
        endsAt: new Date("2026-12-24T16:30:00Z"),
      },
    ]);

    await expect(
      getDoctorAvailability(db, { ...query, modality: "VIDEO" }),
    ).resolves.toEqual([]);
    expect(db.appointment.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            {
              OR: [
                { paymentHoldUntil: null },
                { paymentHoldUntil: { gt: query.now } },
              ],
            },
          ],
        }),
      }),
    );
  });
});
