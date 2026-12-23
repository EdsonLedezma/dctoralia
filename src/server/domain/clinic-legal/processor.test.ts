import { describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({ env: { PROCESSOR_AGREEMENT_GRACE_DAYS: "15" } }));

import {
  PROCESSOR_RELEASES, PROCESSOR_VERSION, processorAccess, processorDocument, processorGraceDays,
} from "./processor";

const release = { version: "2027-01-01", releasedAt: new Date("2027-01-01T06:00:00Z") };
const before = new Date("2026-06-01T00:00:00Z");
const after = new Date("2027-01-02T00:00:00Z");

describe("versionado del contrato de encargo", () => {
  it("usa la última versión publicada e incluye la versión y la clínica en el texto", () => {
    expect(PROCESSOR_VERSION).toBe(PROCESSOR_RELEASES.at(-1)!.version);
    const text = processorDocument("Clínica Norte");
    expect(text).toContain(`Versión ${PROCESSOR_VERSION}`);
    expect(text).toContain("Responsable: Clínica Norte");
  });

  it("las versiones son únicas y en orden cronológico", () => {
    const versions = PROCESSOR_RELEASES.map((item) => item.version);
    expect(new Set(versions).size).toBe(versions.length);
    const dates = PROCESSOR_RELEASES.map((item) => item.releasedAt.getTime());
    expect([...dates].sort((a, b) => a - b)).toEqual(dates);
  });

  it("lee el periodo de gracia de la configuración", () => {
    expect(processorGraceDays()).toBe(15);
  });
});

describe("processorAccess", () => {
  it("la aceptación de la versión vigente habilita las funciones", () => {
    expect(processorAccess("2027-01-01", after, new Date("2027-06-01"), 30, release))
      .toMatchObject({ accepted: true, allowed: true });
  });

  it("una clínica existente conserva acceso durante la gracia", () => {
    const access = processorAccess("2026-12-24", before, new Date("2027-01-20T00:00:00Z"), 30, release);
    expect(access).toMatchObject({ accepted: false, allowed: true });
    expect(access.graceUntil?.toISOString()).toBe("2027-01-31T06:00:00.000Z");
  });

  it("al vencer la gracia exige aceptar la versión nueva", () => {
    expect(processorAccess("2026-12-24", before, new Date("2027-02-01T00:00:00Z"), 30, release))
      .toMatchObject({ accepted: false, allowed: false });
  });

  it("una clínica nueva debe aceptar antes de usar las funciones", () => {
    expect(processorAccess(null, after, after, 30, release))
      .toEqual({ accepted: false, graceUntil: null, allowed: false });
  });
});
