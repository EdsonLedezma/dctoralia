import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import {
  clinicPatientData,
  patientProfileData,
} from "~/server/domain/patients/create-profile";
import { whatsappPurposes } from "~/server/domain/patients/message-consent";
import type { PatientCsvRow } from "./csv";
import { classifyPatientRows } from "./deduplication";

type ImportDb = Pick<
  Prisma.TransactionClient,
  | "user"
  | "patient"
  | "clinicPatient"
  | "doctorPatient"
  | "patientPortalAccess"
  | "patientMessageConsent"
>;
const batchSize = 250;

export async function previewPatients(
  db: Pick<ImportDb, "patient">,
  clinicId: string,
  rows: PatientCsvRow[],
) {
  const patients = await db.patient.findMany({
    where: {
      OR: [
        { clinicId },
        { clinicMemberships: { some: { clinicId } } },
        { appointments: { some: { clinicId } } },
      ],
    },
    select: {
      phone: true,
      contactEmail: true,
      user: { select: { email: true, phone: true } },
    },
  });
  return classifyPatientRows(
    rows,
    patients.flatMap(({ phone, contactEmail, user }) => [
      { phone, email: user.email },
      { phone: user.phone, email: contactEmail },
    ]),
  );
}

export async function importPatients(
  db: ImportDb,
  actor: { clinicId: string; doctorId: string; userId: string },
  rows: PatientCsvRow[],
  contactConsent: boolean,
) {
  const { clinicId, doctorId, userId: addedByUserId } = actor;
  const ready = rows.filter(({ errors }) => !errors.length);
  for (let cursor = 0; cursor < ready.length; cursor += batchSize) {
    // Ids are assigned here because created rows may come back in any order.
    const batch = new Map(
      ready
        .slice(cursor, cursor + batchSize)
        .map((row) => [`c${randomBytes(12).toString("hex")}`, row]),
    );
    await db.user.createMany({
      data: [...batch].map(([id, { name, phone }]) => ({
        id,
        name,
        phone,
        role: "PATIENT",
        isGuest: true,
      })),
    });
    const patients = await db.patient.createManyAndReturn({
      data: [...batch].map(([userId, row]) => ({
        ...patientProfileData({ ...row, phone: row.phone ?? "", userId }),
        contactEmail: row.email,
        clinicId,
      })),
      select: { id: true, userId: true, phone: true },
    });
    await db.clinicPatient.createMany({
      data: patients.map(({ id, userId }) =>
        clinicPatientData({
          clinicId,
          patientId: id,
          addedByUserId,
          importNotes: batch.get(userId)?.notes,
        }),
      ),
    });
    await db.doctorPatient.createMany({
      data: patients.map(({ id }) => ({
        doctorId,
        clinicId,
        patientId: id,
        addedByUserId,
      })),
    });
    await db.patientPortalAccess.createMany({
      data: patients.map(({ id }) => ({ doctorId, clinicId, patientId: id })),
    });
    if (contactConsent) {
      const consentedAt = new Date();
      await db.patientMessageConsent.createMany({
        data: patients
          .filter(({ phone }) => phone)
          .flatMap(({ id }) =>
            whatsappPurposes.map((purpose) => ({
              patientId: id,
              clinicId,
              channel: "WHATSAPP" as const,
              purpose,
              consentedAt,
            })),
          ),
      });
    }
  }
  return ready.length;
}
