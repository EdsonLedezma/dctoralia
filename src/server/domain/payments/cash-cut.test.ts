import { describe, expect, it, vi } from "vitest";
import {
  cashCutBounds,
  clinicDateKey,
  parseDateKey,
  totalsByMethod,
} from "./cash-cut";
import { cashCutCsv } from "./csv-export";

vi.mock("~/env", () => ({ env: {} }));

describe("cash cut", () => {
  it("uses the clinic's calendar for adjacency, payments, and monthly boundaries", () => {
    const zone = "America/Chihuahua";
    const day = new Date("2026-12-31T00:00:00Z");
    const bounds = cashCutBounds(day, zone);
    expect(bounds.payments.gte).toEqual(new Date("2026-12-31T06:00:00Z"));
    expect(bounds.payments.lt).toEqual(new Date("2027-01-01T06:00:00Z"));
    expect(bounds.appointments.gte).toEqual(day);
    expect(bounds.appointments.lt).toEqual(new Date("2027-01-01T00:00:00Z"));
    expect(bounds.month.gte).toEqual(new Date("2026-12-01T06:00:00Z"));
    expect(bounds.month.lt).toEqual(bounds.payments.lt);
    expect(
      clinicDateKey(new Date(bounds.payments.lt.getTime() - 1), zone),
    ).toBe("2026-12-31");
    expect(clinicDateKey(bounds.payments.lt, zone)).toBe("2027-01-01");
  });

  it("handles 23-hour and 25-hour days", () => {
    const zone = "America/Tijuana";
    const spring = cashCutBounds(
      new Date("2026-03-08T00:00:00Z"),
      zone,
    ).payments;
    expect(spring.lt.getTime() - spring.gte.getTime()).toBe(23 * 3_600_000);
    const fall = cashCutBounds(new Date("2026-11-01T00:00:00Z"), zone).payments;
    expect(fall.lt.getTime() - fall.gte.getTime()).toBe(25 * 3_600_000);
  });

  it("starts at the first valid time when a clock change skips midnight", () => {
    const bounds = cashCutBounds(
      new Date("2026-03-08T00:00:00Z"),
      "America/Havana",
    );
    expect(bounds.payments.gte).toEqual(new Date("2026-03-08T05:00:00Z"));
  });

  it("rejects impossible dates and totals amounts per method", () => {
    expect(parseDateKey("2026-02-29")).toBeNull();
    expect(parseDateKey("2028-02-29")).toEqual(
      new Date("2028-02-29T00:00:00Z"),
    );
    expect(
      totalsByMethod([
        { method: "EFECTIVO", amountCents: 1_000 },
        { method: "EFECTIVO", amountCents: 1_250 },
        { method: "TARJETA", amountCents: 5_000 },
      ]),
    ).toEqual({
      byMethod: { EFECTIVO: 2_250, TARJETA: 5_000, TRANSFERENCIA: 0, OTRO: 0 },
      totalCents: 7_250,
    });
  });

  it("exports UTF-8, escapes fields and keeps spreadsheet formulas inert", () => {
    expect(cashCutCsv([["Gómez, Ana", 'cobro "uno"', " =1+1", 1_025]])).toBe(
      '\uFEFF"Gómez, Ana","cobro ""uno""","\' =1+1",1025\r\n',
    );
  });
});
