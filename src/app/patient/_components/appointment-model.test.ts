import { describe, expect, it } from "vitest";
import {
  appointmentOptions,
  appointmentPlace,
  isUpcoming,
  longDay,
  relativeDay,
} from "./appointment-model";

const now = new Date("2027-01-04T18:00:00Z"); // 12:00 in Mexico City
const base = {
  date: "2027-01-04T00:00:00Z",
  time: "13:00",
  status: "CONFIRMED",
  timezone: "America/Mexico_City",
  payments: [] as { voidedAt: Date | null }[],
};

describe("patient appointments", () => {
  it("uses the clinic's clock to tell upcoming from past", () => {
    expect(isUpcoming(base, now)).toBe(true);
    expect(isUpcoming({ ...base, time: "11:59" }, now)).toBe(false);
    expect(isUpcoming({ ...base, status: "CANCELLED" }, now)).toBe(false);
  });
  it("asks to call after the deadline unless a paid visit can be cancelled", () => {
    const changePolicy = {
      start: new Date("2027-01-04T19:00:00Z"),
      deadline: new Date("2027-01-04T17:00:00Z"),
    };
    expect(appointmentOptions({ ...base, changePolicy }, now)).toMatchObject({
      canReschedule: false,
      canCancel: false,
      mustCall: true,
    });
    expect(
      appointmentOptions(
        { ...base, changePolicy, payments: [{ voidedAt: null }] },
        now,
      ),
    ).toMatchObject({
      canReschedule: false,
      canCancel: true,
      losesDeposit: true,
    });
  });
  it("labels days without shifting them to another time zone", () => {
    expect(longDay(base.date, now)).toBe("Lunes 4 de enero");
    expect(longDay("2025-01-04T00:00:00Z", now)).toContain("2025");
    expect(relativeDay(base.date, now)).toBe("Hoy");
    expect(relativeDay("2027-01-05T00:00:00Z", now)).toBe("Mañana");
    expect(relativeDay("2027-01-01T00:00:00Z", now)).toBeNull();
  });
  it("offers directions only for a visit with an address", () => {
    expect(appointmentPlace({ modality: "VIDEO" })?.mapsUrl).toBeNull();
    expect(appointmentPlace({ modality: "PRESENCIAL" })).toBeNull();
    expect(
      appointmentPlace({
        modality: "PRESENCIAL",
        locationAddress: "Calle 1 #2",
      })?.mapsUrl,
    ).toContain("Calle%201%20%232");
  });
});
