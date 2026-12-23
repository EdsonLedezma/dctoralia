import type { Prisma } from "@prisma/client";
import {
  clinicPatientData,
  patientProfileData,
} from "~/server/domain/patients/create-profile";
import type { PatientCsvRow } from "./csv";
import { classifyPatientRows } from "./deduplication";

type ImportDb = Pick<
  Prisma.TransactionClient,
  "user" | "patient" | "clinicPatient"
>;
const batchSize = 250;

export async function previewPatients(
  db: ImportDb,
  clinicId: string,
  rows: PatientCsvRow[],
) {
  const emails = [
    ...new Set(
      rows.flatMap(({ email, errors }) =>
        email && !errors.length ? [email] : [],
      ),
    ),
  ];
  const [patients, reservedEmails] = await Promise.all([
    db.patient.findMany({
      where: {
        OR: [
          { clinicId },
          { clinicMemberships: { some: { clinicId } } },
          { appointments: { some: { clinicId } } },
        ],
      },
      select: { phone: true, user: { select: { email: true, phone: true } } },
    }),
    emails.length
      ? db.user.findMany({
          where: { email: { in: emails, mode: "insensitive" } },
          select: { email: true },
        })
      : [],
  ]);
  return classifyPatientRows(
    rows,
    patients.flatMap(({ phone, user }) => [
      { phone, email: user.email },
      { phone: user.phone, email: null },
    ]),
    new Set(
      reservedEmails.flatMap(({ email }) =>
        email ? [email.toLowerCase()] : [],
      ),
    ),
  );
}

export async function importPatients(
  db: ImportDb,
  clinicId: string,
  addedByUserId: string,
  rows: PatientCsvRow[],
) {
  const ready = rows.filter(({ errors }) => !errors.length);
  for (let cursor = 0; cursor < ready.length; cursor += batchSize) {
    const batch = ready.slice(cursor, cursor + batchSize);
    const users = await db.user.createManyAndReturn({
      data: batch.map(({ name, email, phone }) => ({
        name,
        email,
        phone,
        role: "PATIENT",
        isGuest: true,
      })),
      select: { id: true, email: true, phone: true },
    });
    // Every eligible row has a unique email or phone. Returned rows may arrive in any order.
    const byContact = new Map(
      users.map(({ email, phone, id }) => [email ?? phone, id]),
    );
    const notesByUser = new Map<string, string | null>();
    const data = batch.map((row) => {
      const userId = byContact.get(row.email ?? row.phone);
      if (!userId)
        throw new Error("No se encontró el usuario creado para la fila.");
      notesByUser.set(userId, row.notes);
      return patientProfileData({ ...row, phone: row.phone ?? "", userId });
    });
    const patients = await db.patient.createManyAndReturn({
      data,
      select: { id: true, userId: true },
    });
    await db.clinicPatient.createMany({
      data: patients.map(({ id, userId }) =>
        clinicPatientData({
          clinicId,
          patientId: id,
          addedByUserId,
          importNotes: notesByUser.get(userId),
        }),
      ),
    });
  }
  return ready.length;
}
