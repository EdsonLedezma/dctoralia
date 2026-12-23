import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

import type { ClinicalActor } from "./access";
import {
  createClinicalOrder,
  createClinicalOrderInput,
} from "./clinical-orders";

vi.mock("~/server/domain/patient-portal/consultation-completed", () => ({
  afterConsultationCompleted: vi.fn(),
}));
vi.mock("~/server/domain/messaging/appointment-reminders", () => ({
  cancelPendingAppointmentReminders: vi.fn(),
}));
vi.mock("~/server/domain/messaging/follow-up-reminders", () => ({
  scheduleFollowUpReminder: vi.fn(),
}));

const actor: ClinicalActor = {
  userId: "doctor-user",
  doctorId: "doctor",
  clinicId: "clinic",
  workspaceRole: "DOCTOR",
};
const base = {
  encounterId: "clx1234567890123456789012",
  presumptiveDiagnosis: "Diagnóstico de prueba",
};

describe("órdenes clínicas", () => {
  it("requiere estudios en órdenes y una especialidad en referencias", () => {
    expect(
      createClinicalOrderInput.safeParse({
        ...base,
        type: "LABORATORIO",
        studies: ["  "],
      }).success,
    ).toBe(false);
    expect(
      createClinicalOrderInput.safeParse({
        ...base,
        type: "IMAGEN",
        studies: ["Estudio"],
      }).success,
    ).toBe(true);
    expect(
      createClinicalOrderInput.safeParse({
        ...base,
        type: "REFERENCIA",
        studies: ["Estudio"],
      }).success,
    ).toBe(false);
    expect(
      createClinicalOrderInput.safeParse({
        ...base,
        type: "REFERENCIA",
        destinationSpecialty: "Cardiología",
      }).success,
    ).toBe(true);
  });

  it("exige una consulta firmada del médico en el consultorio activo", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const db = { clinicalEncounter: { findFirst } } as unknown as PrismaClient;
    await expect(
      createClinicalOrder(db, actor, {
        ...base,
        type: "IMAGEN",
        studies: ["Estudio"],
      }),
    ).rejects.toMatchObject({ code: "INVALID_STATE" });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: base.encounterId,
          clinicId: actor.clinicId,
          doctorId: actor.doctorId,
          status: "SIGNED",
          authoredByUserId: actor.userId,
        }),
      }),
    );
  });

  it("registra la orden y su auditoría en la misma transacción", async () => {
    const create = vi
      .fn()
      .mockResolvedValue({
        id: "order",
        patientId: "patient",
        clinicId: "clinic",
      });
    const audit = vi.fn();
    const tx = {
      clinicalOrder: { create },
      clinicalAuditEvent: { create: audit },
    };
    const db = {
      clinicalEncounter: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: base.encounterId, patientId: "patient" }),
      },
      $transaction: vi.fn((callback: (value: typeof tx) => Promise<unknown>) =>
        callback(tx),
      ),
    } as unknown as PrismaClient;
    await createClinicalOrder(db, actor, {
      ...base,
      type: "REFERENCIA",
      destinationSpecialty: "Cardiología",
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        clinicId: actor.clinicId,
        patientId: "patient",
        encounterId: base.encounterId,
        studies: [],
        destinationSpecialty: "Cardiología",
      }),
    });
    expect(audit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "CLINICAL_ORDER_ISSUED",
        actorUserId: actor.userId,
        resourceId: "order",
      }),
    });
  });
});
