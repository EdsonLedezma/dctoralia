import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { validatePatientCsv } from "./csv";
import { previewPatients } from "./import-patients";

describe("importing clinic patients", () => {
  it("deduplicates only against this clinic's phones and emails", async () => {
    const findPatients = vi.fn().mockResolvedValue([
      {
        phone: "55 5555 5555",
        contactEmail: "ficha@example.com",
        user: { email: "cuenta@example.com", phone: null },
      },
    ]);
    const db = {
      patient: { findMany: findPatients },
    } as unknown as Prisma.TransactionClient;
    const rows = validatePatientCsv(
      [
        "name,phone,email",
        "Ana,+525555555555,",
        "Bruno,,ficha@example.com",
        "Celia,,cuenta@example.com",
        "Clara,5512345678,otra@example.com",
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
      ["Correo duplicado en el consultorio."],
      ["Correo duplicado en el consultorio."],
      [],
    ]);
  });
});
