import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  prescription: vi.fn(),
  order: vi.fn(),
  audit: vi.fn(),
  doctor: vi.fn(),
  signature: vi.fn(),
}));
vi.mock("~/server/api/trpc", () => ({ createTRPCContext: mocks.context }));
vi.mock("~/env", () => ({ env: { APP_URL: "https://example.test" } }));
vi.mock("./professional-images", () => ({ readProfessionalImage: vi.fn() }));
vi.mock("~/server/domain/messaging/appointment-reminders", () => ({
  resolveTimeZone: () => "America/Mexico_City",
}));

import { downloadClinicalDocument } from "./document-download";

const request = new Request(
  "https://example.test/api/clinical/prescriptions/receta/pdf",
);
const record = {
  id: "receta",
  clinicId: "clinic",
  patientId: "patient",
  issuedAt: new Date("2026-12-23T17:00:00Z"),
  doctor: {
    user: { name: "Elena López" },
    license: "123456",
    address: "Calle Ejemplo 123",
    phone: "1234567890",
    specialty: "Medicina general",
    professionalProfile: { degreeInstitution: "Universidad de ejemplo" },
  },
  clinic: { name: "Consultorio" },
  encounter: { appointment: null },
  patient: { user: { name: "Ana Pérez" }, birthDate: null },
  medications: [
    {
      name: "Medicamento",
      dose: "Dosis",
      route: "Oral",
      frequency: "Diaria",
      duration: "Una semana",
    },
  ],
};

function session(role: "DOCTOR" | "PATIENT", membershipRole = "DOCTOR") {
  mocks.context.mockResolvedValue({
    session: { user: { id: "user", role } },
    getWorkspace: async () => ({ clinicId: "clinic", membershipRole }),
    db: {
      clinicalPrescription: { findFirst: mocks.prescription },
      clinicalOrder: { findFirst: mocks.order },
      clinicalAuditEvent: { create: mocks.audit },
      doctor: { findUnique: mocks.doctor },
      documentSignature: { findUnique: mocks.signature },
    },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.doctor.mockResolvedValue({ id: "doctor" });
});

describe("descargas de documentos clínicos", () => {
  it("exige sesión y deniega el acceso clínico a recepción", async () => {
    mocks.context.mockResolvedValue({ session: null });
    expect(
      (await downloadClinicalDocument(request, "prescription", "receta"))
        .status,
    ).toBe(401);
    session("DOCTOR", "RECEPTIONIST");
    expect(
      (await downloadClinicalDocument(request, "prescription", "receta"))
        .status,
    ).toBe(403);
    expect(mocks.prescription).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("limita al paciente a sus recetas de consultas firmadas y audita las descargas", async () => {
    session("PATIENT");
    expect(
      (await downloadClinicalDocument(request, "order", "orden")).status,
    ).toBe(403);
    expect(mocks.order).not.toHaveBeenCalled();
    mocks.prescription.mockResolvedValue(record);
    const response = await downloadClinicalDocument(
      request,
      "prescription",
      record.id,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(mocks.prescription).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: record.id,
          encounter: { status: "SIGNED" },
          OR: [
            { patient: { userId: "user" } },
            {
              patient: { accountLink: { userId: "user", active: true } },
              encounter: {
                appointment: { modality: "VIDEO", status: "COMPLETED" },
              },
            },
          ],
        },
      }),
    );
    expect(mocks.audit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        clinicId: record.clinicId,
        patientId: record.patientId,
        actorUserId: "user",
        resourceId: record.id,
        action: "CLINICAL_PRESCRIPTION_PDF_GENERATED",
      }),
    });
  });

  it("limita PDFs a la clínica activa y avisa al médico si falta la institución", async () => {
    session("DOCTOR");
    mocks.prescription.mockResolvedValue({
      ...record,
      doctor: { ...record.doctor, professionalProfile: null },
    });
    const response = await downloadClinicalDocument(
      request,
      "prescription",
      record.id,
    );
    expect(response.status).toBe(422);
    expect(await response.text()).toContain(
      "institución que expidió el título",
    );
    expect(mocks.prescription).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: record.id,
          clinicId: "clinic",
          doctorId: "doctor",
        }),
      }),
    );
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("conserva el enlace de verificación en el PDF de una receta anulada", async () => {
    session("PATIENT");
    mocks.prescription.mockResolvedValue({
      ...record,
      voidedAt: new Date("2026-12-24T17:00:00Z"),
      voidReason: "Corrección",
    });
    const id = "223564b6-6df7-4c1c-be62-2cdffdd9ff82";
    mocks.signature.mockResolvedValue({
      id,
      rfc: "LOPE900101AA1",
      signerName: "Elena López",
      serialNumber: "00001000000700012345",
      signedAt: record.issuedAt,
      digest: "0".repeat(64),
      verification: "CHAIN_UNVERIFIED",
    });
    const response = await downloadClinicalDocument(
      request,
      "prescription",
      record.id,
    );
    expect(response.status).toBe(200);
    expect(
      Buffer.from(await response.arrayBuffer()).toString("latin1"),
    ).toContain(`https://example.test/verificar/${id}`);
    expect(mocks.signature).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          clinicId_type_documentId: {
            clinicId: "clinic",
            type: "RECETA",
            documentId: record.id,
          },
        },
      }),
    );
  });
});
