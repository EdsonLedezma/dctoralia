import { describe, expect, it, vi } from "vitest";
vi.mock("~/trpc/react", () => ({ api: {} }));
import { withItem } from "./chips-field";
import { historyPatch } from "./medical-profile";

describe("medical profile sections", () => {
  it("keeps every other list when one section is saved", () => {
    const lastUpdated = new Date("2026-12-30T00:00:00Z");
    const history = {
      allergies: ["Penicilina"],
      medications: ["Losartán"],
      chronicDiseases: [],
      surgeries: ["Apéndice"],
      immunizations: ["Influenza"],
      lastUpdated,
    } as unknown as Parameters<typeof historyPatch>[1];
    expect(historyPatch("p", history, { allergies: [] })).toEqual({
      patientId: "p",
      allergies: [],
      medications: ["Losartán"],
      chronicDiseases: [],
      surgeries: ["Apéndice"],
      immunizations: ["Influenza"],
      lastUpdated,
    });
  });
  it("sends an explicit empty version for a profile that does not exist", () => {
    expect(historyPatch("p", null, {}).lastUpdated).toBeNull();
  });
  it("adds trimmed items once and keeps commas inside one item", () => {
    expect(withItem(["Penicilina"], "  penicilina ")).toEqual(["Penicilina"]);
    expect(withItem([], "Metformina 850 mg,  cada 12 h")).toEqual([
      "Metformina 850 mg, cada 12 h",
    ]);
    expect(withItem(["A"], "   ")).toEqual(["A"]);
  });
});
