import { Prisma, type PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

import {
  patientClinicalScope,
  type ClinicalActor,
} from "~/server/domain/clinical/access";
import {
  readClinicalHistory,
  saveClinicalHistory,
  saveClinicalHistoryInput,
} from "./history";

const actor: ClinicalActor = {
  clinicId: "clinic-1",
  doctorId: "doctor-1",
  userId: "user-1",
  workspaceRole: "DOCTOR",
};
const values = {
  patientId: "c000000000000000000000001",
  version: 1,
  familyHistory: "Antecedente familiar ficticio",
  pathologicalHistory: "",
  nonPathologicalHistory: "",
  gynecologicHistory: "",
  presentIllness: "",
  reviewOfSystems: "",
  physicalExamination: "",
};

function fixture() {
  const tx = {
    patient: { findFirst: vi.fn().mockResolvedValue({ id: values.patientId }) },
    clinicalHistory: {
      create: vi.fn().mockResolvedValue({ id: "history" }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn().mockResolvedValue({ id: "history", version: 2 }),
      findUniqueOrThrow: vi
        .fn()
        .mockResolvedValue({ id: "history", version: 2 }),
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

describe("historia clínica del médico", () => {
  it("allows a missing gynecologic history but requires some clinical content", () => {
    expect(
      saveClinicalHistoryInput.safeParse({
        ...values,
        gynecologicHistory: null,
      }).success,
    ).toBe(true);
    expect(
      saveClinicalHistoryInput.safeParse({ ...values, familyHistory: " " })
        .success,
    ).toBe(false);
  });

  it("reads and audits the history inside the treating doctor's clinic scope", async () => {
    const { db, tx } = fixture();
    await expect(
      readClinicalHistory(db, actor, values.patientId),
    ).resolves.toEqual({ history: { id: "history", version: 2 } });
    expect(tx.patient.findFirst).toHaveBeenCalledWith({
      where: { id: values.patientId, ...patientClinicalScope(actor) },
      select: { id: true },
    });
    expect(tx.clinicalHistory.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          clinicId_patientId: {
            clinicId: actor.clinicId,
            patientId: values.patientId,
          },
        },
      }),
    );
    expect(tx.clinicalAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "CLINICAL_RECORD_READ",
        resourceId: "history",
      }),
    });
  });

  it("increments the version and appends an audit event without copying history text", async () => {
    const { db, tx } = fixture();
    await expect(saveClinicalHistory(db, actor, values)).resolves.toMatchObject(
      { status: "saved" },
    );
    expect(tx.clinicalHistory.updateMany).toHaveBeenCalledWith({
      where: {
        clinicId: actor.clinicId,
        patientId: values.patientId,
        version: 1,
      },
      data: expect.objectContaining({
        updatedByUserId: actor.userId,
        version: { increment: 1 },
        gynecologicHistory: null,
      }),
    });
    expect(tx.clinicalAuditEvent.create).toHaveBeenCalledWith({
      data: {
        clinicId: actor.clinicId,
        patientId: values.patientId,
        actorUserId: actor.userId,
        resourceType: "CLINICAL_HISTORY",
        resourceId: "history",
        action: "CLINICAL_HISTORY_UPDATED",
        metadata: { version: 2 },
      },
    });
  });

  it("returns a conflict for a stale edit or concurrent first save", async () => {
    const { db, tx } = fixture();
    tx.clinicalHistory.updateMany.mockResolvedValue({ count: 0 });
    await expect(saveClinicalHistory(db, actor, values)).resolves.toEqual({
      status: "conflict",
    });
    tx.clinicalHistory.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Existing history", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    await expect(
      saveClinicalHistory(db, actor, { ...values, version: 0 }),
    ).resolves.toEqual({ status: "conflict" });
    expect(tx.clinicalAuditEvent.create).not.toHaveBeenCalled();
  });

  it("does not read or modify history of a patient outside the clinical scope", async () => {
    const { db, tx } = fixture();
    tx.patient.findFirst.mockResolvedValue(null);
    await expect(
      readClinicalHistory(db, actor, values.patientId),
    ).resolves.toBeNull();
    await expect(saveClinicalHistory(db, actor, values)).resolves.toEqual({
      status: "missing",
    });
    expect(tx.clinicalHistory.findUnique).not.toHaveBeenCalled();
    expect(tx.clinicalHistory.updateMany).not.toHaveBeenCalled();
  });
});
