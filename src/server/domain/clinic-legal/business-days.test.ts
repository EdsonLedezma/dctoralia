import { describe, expect, it } from "vitest";
import { addBusinessDays, deadlineAlert, isBusinessDay, localDate } from "./business-days";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

describe("isBusinessDay", () => {
  it("excluye fines de semana", () => {
    expect(isBusinessDay(day("2026-12-26"))).toBe(false);
    expect(isBusinessDay(day("2026-12-27"))).toBe(false);
    expect(isBusinessDay(day("2026-12-28"))).toBe(true);
  });

  it.each([
    "2026-01-01", "2026-02-02", "2026-03-16", "2026-05-01",
    "2026-09-16", "2026-11-16", "2026-12-25", "2027-02-01", "2027-03-15", "2030-10-01",
  ])("excluye el día festivo oficial %s", (value) => {
    expect(isBusinessDay(day(value))).toBe(false);
  });

  it("no confunde otros lunes con días festivos", () => {
    expect(isBusinessDay(day("2026-02-09"))).toBe(true);
    expect(isBusinessDay(day("2026-03-23"))).toBe(true);
    expect(isBusinessDay(day("2026-10-01"))).toBe(true);
  });

  it("acepta días inhábiles adicionales configurados", () => {
    expect(isBusinessDay(day("2026-04-02"), ["2026-04-02"])).toBe(false);
  });
});

describe("addBusinessDays", () => {
  it("cuenta desde el día siguiente y salta festivos y fines de semana", () => {
    expect(iso(addBusinessDays(day("2026-12-23"), 1))).toBe("2026-12-24");
    expect(iso(addBusinessDays(day("2026-12-24"), 1))).toBe("2026-12-28");
    expect(iso(addBusinessDays(day("2026-01-28"), 3))).toBe("2026-02-03");
  });

  it("calcula el plazo de 20 días hábiles a través del año nuevo", () => {
    expect(iso(addBusinessDays(day("2026-12-23"), 20))).toBe("2027-01-22");
  });

  it("calcula el plazo de 15 días hábiles", () => {
    expect(iso(addBusinessDays(day("2026-11-10"), 15))).toBe("2026-12-02");
  });
});

describe("localDate", () => {
  it("usa la fecha del consultorio y no la de UTC", () => {
    expect(iso(localDate(new Date("2026-12-24T05:00:00Z"), "America/Mexico_City"))).toBe("2026-12-23");
    expect(iso(localDate(new Date("2026-12-24T07:00:00Z"), "America/Mexico_City"))).toBe("2026-12-24");
  });
});

describe("deadlineAlert", () => {
  const today = day("2026-12-21");
  it("marca vencidas y próximas a vencer", () => {
    expect(deadlineAlert(day("2026-12-18"), today)).toBe("OVERDUE");
    expect(deadlineAlert(day("2026-12-21"), today)).toBe("DUE_SOON");
    expect(deadlineAlert(day("2026-12-24"), today)).toBe("DUE_SOON");
    expect(deadlineAlert(day("2027-01-05"), today)).toBeNull();
  });
});
