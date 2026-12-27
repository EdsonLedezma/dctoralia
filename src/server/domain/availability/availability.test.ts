import { describe, expect, it } from "vitest";
import { calculateAvailability } from "./availability";
import { clinicBoundary, clinicInstant } from "./clinic-time";

const mexico = "America/Mexico_City";
const base = {
  duration: 30,
  bufferMinutes: 0,
  exceptions: [],
  appointments: [],
  startDate: "2026-12-01",
  timezone: mexico,
  now: new Date("2026-12-01T00:00:00Z"),
};
const morning = {
  dayOfWeek: 2,
  startTime: "09:00",
  endTime: "10:00",
  locationId: "centro",
};
const afternoon = {
  dayOfWeek: 2,
  startTime: "15:00",
  endTime: "16:00",
  locationId: "norte",
};

describe("calculateAvailability", () => {
  it("returns split shifts in time order with their assigned locations", () => {
    const slots = calculateAvailability({
      ...base,
      blocks: [afternoon, morning],
    });
    expect(slots.map(({ time, block }) => [time, block.locationId])).toEqual([
      ["09:00", "centro"],
      ["09:15", "centro"],
      ["09:30", "centro"],
      ["15:00", "norte"],
      ["15:15", "norte"],
      ["15:30", "norte"],
    ]);
    expect(
      calculateAvailability({
        ...base,
        blocks: [morning, afternoon],
        candidateTime: "12:00",
      }),
    ).toEqual([]);
  });

  it("blocks an entire vacation across calendar days and reopens at its end", () => {
    const day = { ...morning, dayOfWeek: 3 };
    const blocks = [
      morning,
      day,
      { ...day, dayOfWeek: 4 },
      { ...day, dayOfWeek: 5 },
    ];
    const slots = calculateAvailability({
      ...base,
      blocks,
      endDate: "2026-12-04",
      exceptions: [
        {
          startsAt: clinicBoundary("2026-12-01", 0, mexico)!,
          endsAt: clinicBoundary("2026-12-04", 0, mexico)!,
        },
      ],
    });
    expect(slots.map((slot) => slot.date)).toEqual([
      "2026-12-04",
      "2026-12-04",
      "2026-12-04",
    ]);
  });

  it("uses half-open bounds for a partial block and rejects off-grid writes that overlap", () => {
    const data = {
      ...base,
      blocks: [{ ...morning, endTime: "12:00" }],
      exceptions: [
        {
          startsAt: clinicInstant(base.startDate, "09:30", mexico)!,
          endsAt: clinicInstant(base.startDate, "10:45", mexico)!,
        },
      ],
    };
    expect(calculateAvailability(data).map((slot) => slot.time)).toEqual([
      "09:00",
      "10:45",
      "11:00",
      "11:15",
      "11:30",
    ]);
    expect(calculateAvailability({ ...data, candidateTime: "09:01" })).toEqual(
      [],
    );
    expect(
      calculateAvailability({ ...data, candidateTime: "10:46" })[0]?.available,
    ).toBe(true);
  });

  it("applies the buffer before and after an appointment and across sites", () => {
    const slots = calculateAvailability({
      ...base,
      blocks: [morning, { ...afternoon, startTime: "10:00", endTime: "11:30" }],
      bufferMinutes: 15,
      appointments: [
        { date: new Date("2026-12-01T00:00:00Z"), time: "09:45", duration: 30 },
      ],
    });
    expect(
      slots.filter((slot) => slot.available).map((slot) => slot.time),
    ).toEqual(["09:00", "10:30", "10:45", "11:00"]);
    expect(slots.find((slot) => slot.time === "10:15")?.available).toBe(false);
  });

  it("finds the next bookable slot using the clinic date near UTC midnight", () => {
    const [slot] = calculateAvailability({
      ...base,
      startDate: "2026-12-01",
      endDate: "2026-12-02",
      timezone: "America/Tijuana",
      now: new Date("2026-12-02T06:00:00Z"),
      firstAvailable: true,
      blocks: [{ ...morning, startTime: "22:00", endTime: "23:59" }],
    });
    expect(slot).toMatchObject({ date: "2026-12-01", time: "22:15" });
  });

  it("carries the buffer across local midnight and skips occupied slots in the directory", () => {
    const [slot] = calculateAvailability({
      ...base,
      bufferMinutes: 15,
      firstAvailable: true,
      blocks: [{ ...morning, startTime: "00:00", endTime: "01:30" }],
      appointments: [
        { date: new Date("2026-11-30T00:00:00Z"), time: "23:45", duration: 15 },
      ],
    });
    expect(slot).toMatchObject({ date: "2026-12-01", time: "00:15" });
  });

  it("skips nonexistent spring hours and requires the elapsed duration to fit", () => {
    const data = {
      ...base,
      startDate: "2026-03-08",
      now: new Date("2026-03-08T00:00:00Z"),
      timezone: "America/New_York",
      blocks: [
        { ...morning, dayOfWeek: 0, startTime: "01:30", endTime: "03:15" },
      ],
    };
    expect(calculateAvailability(data).map((slot) => slot.time)).toEqual([
      "01:30",
      "01:45",
    ]);
    expect(calculateAvailability({ ...data, candidateTime: "02:15" })).toEqual(
      [],
    );
  });

  it("does not offer the repeated fall hour twice", () => {
    const slots = calculateAvailability({
      ...base,
      startDate: "2026-11-01",
      timezone: "America/New_York",
      now: new Date("2026-11-01T05:45:00Z"),
      blocks: [
        { ...morning, dayOfWeek: 0, startTime: "01:00", endTime: "02:30" },
      ],
    });
    expect(slots.map((slot) => slot.time)).toEqual(["02:00"]);
  });
});
