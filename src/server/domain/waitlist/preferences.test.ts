import { describe, expect, it, vi } from "vitest";
import { matchesPreferences, waitlistPreferences } from "./preferences";
import { matchingSlot } from "./offers";

vi.mock("~/env", () => ({ env: {} }));

describe("preferencias de lista de espera", () => {
  it("comprueba la fecha local, duración completa, disponibilidad y ventana liberada", () => {
    const unavailable = { date: "2027-01-04", time: "09:00", available: false };
    const early = { date: "2027-01-04", time: "08:45", available: true };
    const matching = { date: "2027-01-04", time: "09:15", available: true };
    const late = { date: "2027-01-04", time: "09:45", available: true };
    const wrongDay = { ...matching, date: "2027-01-05" };
    const release = {
      startsAt: new Date("2027-01-04T15:00:00Z"),
      endsAt: new Date("2027-01-04T16:00:00Z"),
    };
    const entry = {
      startDate: new Date("2027-01-04"),
      endDate: new Date("2027-01-04"),
      windows: [{ start: "09:00", end: "10:00" }],
    };
    expect(
      matchingSlot(
        [unavailable, early, late, wrongDay, matching],
        entry,
        release,
        30,
        "America/Mexico_City",
      ),
    ).toBe(matching);
    expect(
      matchingSlot([matching], entry, release, 60, "America/Mexico_City"),
    ).toBeUndefined();
  });

  it("permite cualquier franja, acepta 24:00 como límite y valida fechas reales", () => {
    expect(matchesPreferences([], "09:00", 30)).toBe(true);
    expect(
      matchesPreferences([{ start: "23:00", end: "24:00" }], "23:30", 30),
    ).toBe(true);
    expect(
      matchesPreferences([{ start: "23:00", end: "24:00" }], "23:30", 31),
    ).toBe(false);
    expect(
      waitlistPreferences.safeParse({
        channel: "APP",
        startDate: "2027-02-29",
        endDate: "2027-03-01",
        windows: [],
      }).success,
    ).toBe(false);
    expect(
      waitlistPreferences.safeParse({
        channel: "APP",
        startDate: "2027-01-01",
        endDate: "2027-04-01",
        windows: [],
      }).success,
    ).toBe(false);
  });
});
