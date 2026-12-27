import { describe, expect, it } from "vitest";

import { encounterDiagnosesInput } from "./diagnoses";

describe("diagnósticos de la consulta", () => {
  it("snapshot the catalog description and preserve primary designation", () => {
    expect(
      encounterDiagnosesInput.parse([
        {
          code: "I10",
          isPrimary: true,
          description: "Texto proporcionado por el cliente",
        },
        { code: "e119", isPrimary: false },
      ]),
    ).toEqual([
      {
        code: "I10",
        isPrimary: true,
        description: expect.stringMatching(/hipertensi/i),
      },
      {
        code: "E11.9",
        isPrimary: false,
        description: expect.stringMatching(/diabetes/i),
      },
    ]);
    expect(encounterDiagnosesInput.parse([])).toEqual([]);
  });

  it("rejects unsupported codes, duplicates, or ambiguous primary diagnoses", () => {
    expect(
      encounterDiagnosesInput.safeParse([{ code: "Z99.8x", isPrimary: true }])
        .success,
    ).toBe(false);
    expect(
      encounterDiagnosesInput.safeParse([{ code: "I10", isPrimary: false }])
        .success,
    ).toBe(false);
    expect(
      encounterDiagnosesInput.safeParse([
        { code: "e119", isPrimary: true },
        { code: "E11.9", isPrimary: false },
      ]).success,
    ).toBe(false);
    expect(
      encounterDiagnosesInput.safeParse([
        { code: "I10", isPrimary: true },
        { code: "E11.9", isPrimary: true },
      ]).success,
    ).toBe(false);
  });
});
