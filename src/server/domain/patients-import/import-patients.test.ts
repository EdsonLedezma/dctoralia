import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { validatePatientCsv } from "./csv";
import { importPatients, previewPatients } from "./import-patients";

describe("importing clinic patients", () => {
  it("deduplicates existing patients using the clinic membership and legacy links", async () => {
    const findPatients = vi
      .fn()
      .mockResolvedValue([
        { phone: "55 5555 5555", user: { email: null, phone: null } },
      ]);
    const findUsers = vi
      .fn()
      .mockResolvedValue([{ email: "reserved@example.com" }]);
    const db = {
      patient: { findMany: findPatients },
      user: { findMany: findUsers },
    } as unknown as Prisma.TransactionClient;
    const rows = validatePatientCsv(
      [
        "name,phone,email",
        "Ana,+525555555555,",
        "Bruno,,reserved@example.com",
        "Clara,5512345678,",
      ].join("\n"),
    );

    const preview = await previewPatients(db, "clinic-a", rows);
    expect(findPatients).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { clinicId: "clinic-a" },
            { clinicMemberships: { some: { clinicId: "clinic-a" } } },
            { appointments: { some: { clinicId: "clinic-a" } } },
          ],
        },
      }),
    );
    expect(preview.map(({ errors }) => errors)).toEqual([
      ["Teléfono duplicado en el consultorio."],
      ["Este correo no está disponible para el alta."],
      [],
    ]);
  });

  it("creates guest identities, profiles and memberships, preserving clinic-local notes", async () => {
    const createUsers = vi.fn().mockResolvedValue([
      { id: "user-b", email: "b@example.com", phone: null },
      { id: "user-a", email: null, phone: "+525512345678" },
    ]);
    const createPatients = vi.fn().mockResolvedValue([
      { id: "patient-b", userId: "user-b" },
      { id: "patient-a", userId: "user-a" },
    ]);
    const createMemberships = vi.fn().mockResolvedValue({ count: 2 });
    // No consent or messaging delegate is needed for patient import.
    const db = {
      user: { createManyAndReturn: createUsers },
      patient: { createManyAndReturn: createPatients },
      clinicPatient: { createMany: createMemberships },
    } as unknown as Prisma.TransactionClient;

    const rows = validatePatientCsv(
      [
        "nombre,teléfono,correo,notas",
        "Ana,5512345678,,nota Ana",
        "Bruno,,b@example.com,nota Bruno",
        "Celia,,,",
      ].join("\n"),
    );
    await expect(
      importPatients(db, "clinic-a", "doctor-a", rows),
    ).resolves.toBe(2);
    expect(createUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          {
            name: "Ana",
            role: "PATIENT",
            isGuest: true,
            email: null,
            phone: "+525512345678",
          },
          {
            name: "Bruno",
            role: "PATIENT",
            isGuest: true,
            email: "b@example.com",
            phone: null,
          },
        ],
      }),
    );
    expect(createPatients).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({ userId: "user-a", phone: "+525512345678" }),
          expect.objectContaining({ userId: "user-b", phone: "" }),
        ],
      }),
    );
    expect(createMemberships).toHaveBeenCalledWith({
      data: [
        {
          clinicId: "clinic-a",
          patientId: "patient-b",
          addedByUserId: "doctor-a",
          importNotes: "nota Bruno",
        },
        {
          clinicId: "clinic-a",
          patientId: "patient-a",
          addedByUserId: "doctor-a",
          importNotes: "nota Ana",
        },
      ],
    });
  });
});
