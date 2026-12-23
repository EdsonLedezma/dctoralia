import { describe, expect, it } from "vitest";

import { getUtcDayBounds, timeToMinutes } from "./appointment-time";

describe("appointment-time", () => {
  it("acepta únicamente horas normalizadas", () => {
    expect(timeToMinutes("09:30")).toBe(570);
    expect(timeToMinutes("9:30")).toBeNull();
    expect(timeToMinutes("24:00")).toBeNull();
  });

  it("calcula un rango UTC de día completo", () => {
    const bounds = getUtcDayBounds(new Date("2026-09-16T18:30:00.000Z"));

    expect(bounds.start.toISOString()).toBe("2026-09-16T00:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-09-17T00:00:00.000Z");
  });
});
