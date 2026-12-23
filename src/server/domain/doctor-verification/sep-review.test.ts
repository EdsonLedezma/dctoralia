import type { PrismaClient } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/env", () => ({ env: {} }));

import type { SepRegistry } from "~/server/integrations/sep/registry";
import { checkDoctorWithSep, classifySepLookup, SEP_VERIFIED_NOTE } from "./sep-review";

const record = {
  license: "12345678", givenNames: "MARÍA JOSÉ", firstSurname: "PÉREZ",
  secondSurname: "LÓPEZ", profession: "MÉDICO CIRUJANO",
};

function fakeDb(overrides: { license?: string; quota?: number; updated?: number } = {}) {
  const doctor = {
    license: overrides.license ?? "12345678",
    specialty: "medicina-general",
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    user: { name: "Dra. María José Pérez López" },
    sepLookup: null,
  };
  const tx = {
    doctor: { updateMany: vi.fn().mockResolvedValue({ count: overrides.updated ?? 1 }) },
    doctorSepLookup: { upsert: vi.fn().mockResolvedValue({}) },
  };
  const db = {
    doctor: { findUnique: vi.fn().mockResolvedValue(doctor) },
    legalRateLimit: { upsert: vi.fn().mockResolvedValue({ count: overrides.quota ?? 1 }) },
    $transaction: vi.fn((run: (client: typeof tx) => Promise<unknown>) => run(tx)),
  };
  return { db: db as unknown as PrismaClient, tx, raw: db };
}

const registry = (lookup: SepRegistry["lookup"]): SepRegistry => ({ lookup: vi.fn(lookup) });

describe("classifySepLookup", () => {
  it("distingue coincidencia, parcial y sin resultados", () => {
    expect(classifySepLookup({ name: "María José Pérez López", specialty: "medicina-general" }, record)).toBe("MATCH");
    expect(classifySepLookup({ name: "María José Pérez López", specialty: "cardiologia" }, record)).toBe("PARTIAL");
    expect(classifySepLookup({ name: "Ana Pérez López", specialty: "medicina-general" }, record)).toBe("PARTIAL");
    expect(classifySepLookup({ name: "Ana", specialty: "x" }, null)).toBe("NOT_FOUND");
  });
});

describe("checkDoctorWithSep", () => {
  beforeEach(() => vi.clearAllMocks());

  it("verifica automáticamente y guarda sólo la evidencia mínima", async () => {
    const { db, tx } = fakeDb();
    await expect(checkDoctorWithSep(db, "doc", { registry: registry(async () => record) })).resolves.toBe("MATCH");
    expect(tx.doctor.updateMany.mock.calls[0]![0].data).toMatchObject({
      licenseVerificationStatus: "VERIFIED", licenseReviewNote: SEP_VERIFIED_NOTE,
    });
    const evidence = tx.doctorSepLookup.upsert.mock.calls[0]![0].create;
    expect(Object.keys(evidence).sort()).toEqual(["checkedAt", "doctorId", "license", "profession", "result", "source"]);
    expect(evidence).toMatchObject({ result: "MATCH", profession: "MÉDICO CIRUJANO" });
  });

  it("deja pendiente la coincidencia parcial", async () => {
    const { db, tx } = fakeDb();
    const result = await checkDoctorWithSep(db, "doc", {
      registry: registry(async () => ({ ...record, profession: "LICENCIATURA EN ENFERMERÍA" })),
    });
    expect(result).toBe("PARTIAL");
    expect(tx.doctor.updateMany.mock.calls[0]![0].data).not.toHaveProperty("licenseVerificationStatus");
  });

  it("no lanza si la SEP falla y lo registra como no disponible", async () => {
    const { db, tx } = fakeDb();
    const result = await checkDoctorWithSep(db, "doc", {
      registry: registry(async () => { throw new Error("timeout"); }),
    });
    expect(result).toBe("UNAVAILABLE");
    expect(tx.doctorSepLookup.upsert.mock.calls[0]![0].create.result).toBe("UNAVAILABLE");
  });

  it("respeta el límite de consultas sin llamar al registro", async () => {
    const { db } = fakeDb({ quota: 999 });
    const lookup = registry(async () => record);
    await expect(checkDoctorWithSep(db, "doc", { registry: lookup })).resolves.toBe("RATE_LIMIT");
    expect(lookup.lookup).not.toHaveBeenCalled();
  });

  it("rechaza formatos de cédula inválidos sin consultar", async () => {
    const { db } = fakeDb({ license: "12-34" });
    const lookup = registry(async () => record);
    await expect(checkDoctorWithSep(db, "doc", { registry: lookup })).resolves.toBe("INVALID_LICENSE");
    expect(lookup.lookup).not.toHaveBeenCalled();
  });

  it("descarta el resultado si la cédula cambió durante la consulta", async () => {
    const { db, tx } = fakeDb({ updated: 0 });
    await checkDoctorWithSep(db, "doc", { registry: registry(async () => record) });
    expect(tx.doctorSepLookup.upsert).not.toHaveBeenCalled();
  });

  it("no hace nada si la función está apagada y no hay registro inyectado", async () => {
    const { db, raw } = fakeDb();
    await expect(checkDoctorWithSep(db, "doc")).resolves.toBeNull();
    expect(raw.doctor.findUnique).not.toHaveBeenCalled();
  });
});
