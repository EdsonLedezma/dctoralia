import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

import {
  patientClinicalScope,
  type ClinicalActor,
} from "~/server/domain/clinical/access";
import { createConsent, signConsent } from "./consents";

vi.mock("~/env", () => ({ env: { NODE_ENV: "test" } }));

const actor = {
  clinicId: "clinic",
  doctorId: "doctor",
  userId: "user",
  workspaceRole: "DOCTOR",
} satisfies ClinicalActor;
const input = {
  patientId: "patient",
  templateId: "template",
  encounterId: "encounter",
  procedure: "Procedimiento de prueba",
  location: "Ciudad de México",
};
const clinic = {
  name: "Consultorio de prueba",
  timezone: "America/Mexico_City",
};

function fixture() {
  const tx = {
    patient: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ user: { name: "Paciente de prueba" } }),
    },
    user: {
      findUnique: vi.fn().mockResolvedValue({ name: "Médico de prueba" }),
    },
    consentTemplate: {
      findFirst: vi
        .fn()
        .mockResolvedValue({
          title: "Consentimiento",
          body: "Acepto {{procedimiento}}",
        }),
    },
    clinicalEncounter: {
      findFirst: vi.fn().mockResolvedValue({ id: input.encounterId }),
    },
    informedConsent: {
      create: vi.fn().mockResolvedValue({ id: "consent" }),
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn(),
    },
    clinicalAuditEvent: { create: vi.fn().mockResolvedValue({ id: "audit" }) },
  };
  const db = {
    ...tx,
    $transaction: vi.fn((callback: (transaction: typeof tx) => unknown) =>
      callback(tx),
    ),
  } as unknown as PrismaClient;
  return { db, tx };
}

describe("consentimientos de un consultorio", () => {
  it("snapshots tenant, rendered template and named signers when generating the document", async () => {
    const { db, tx } = fixture();
    await expect(createConsent(db, actor, clinic, input)).resolves.toEqual({
      id: "consent",
    });
    expect(tx.consentTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: input.templateId, clinicId: actor.clinicId },
    });
    expect(tx.informedConsent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ...input,
        clinicId: actor.clinicId,
        doctorId: actor.doctorId,
        title: "Consentimiento",
        body: "Acepto Procedimiento de prueba",
        patientName: "Paciente de prueba",
        doctorName: "Médico de prueba",
        clinicName: clinic.name,
      }),
    });
    expect(tx.clinicalAuditEvent.create).toHaveBeenCalledTimes(1);
  });

  it("rejects an encounter outside the patient and clinician scope", async () => {
    const { db, tx } = fixture();
    tx.clinicalEncounter.findFirst.mockResolvedValue(null);
    await expect(createConsent(db, actor, clinic, input)).rejects.toMatchObject(
      { code: "INVALID_RELATIONSHIP" },
    );
    expect(tx.clinicalEncounter.findFirst).toHaveBeenCalledWith({
      where: {
        id: input.encounterId,
        patientId: input.patientId,
        clinicId: actor.clinicId,
        doctorId: actor.doctorId,
      },
      select: { id: true },
    });
    expect(tx.informedConsent.create).not.toHaveBeenCalled();
  });

  it("returns the original PDF on repeat signing and scopes the lookup", async () => {
    const { db, tx } = fixture();
    tx.informedConsent.findFirst.mockResolvedValue({
      signedAt: new Date(),
      pdfFileId: "stored-pdf",
    });
    await expect(
      signConsent(db, actor, {
        consentId: "consent",
        patientSignature: "",
        doctorSignature: "",
        witnesses: [],
      }),
    ).resolves.toEqual({ pdfFileId: "stored-pdf" });
    expect(tx.informedConsent.findFirst).toHaveBeenCalledWith({
      where: {
        id: "consent",
        clinicId: actor.clinicId,
        doctorId: actor.doctorId,
        patient: patientClinicalScope(actor),
      },
    });
    expect(tx.informedConsent.updateMany).not.toHaveBeenCalled();
  });
});
