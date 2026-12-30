import type { Prisma } from "@prisma/client";

type DoctorInClinic = { doctorId: string; clinicId: string };

/** Fichas owned by, or linked to, one portal account. */
export function accountPatientScope(userId: string): Prisma.PatientWhereInput {
  return {
    OR: [{ userId }, { accountLink: { userId, active: true } }],
  };
}

/** People this doctor may book for: their patients plus contacts already in their agenda. */
export function doctorAgendaPatientScope({
  doctorId,
  clinicId,
}: DoctorInClinic): Prisma.PatientWhereInput {
  return {
    OR: [
      { doctorPatients: { some: { doctorId, clinicId } } },
      { appointments: { some: { doctorId, clinicId } } },
      { encounters: { some: { doctorId, clinicId } } },
    ],
  };
}

/**
 * Doctors a visitor may see and book. The public only reaches verified
 * doctors; a patient also reaches the doctors who added them.
 */
export function bookableDoctorScope(
  patientUserId?: string,
): Prisma.DoctorWhereInput {
  const verified = { licenseVerificationStatus: "VERIFIED" as const };
  return patientUserId
    ? {
        OR: [
          verified,
          {
            doctorPatients: {
              some: { patient: accountPatientScope(patientUserId) },
            },
          },
        ],
      }
    : verified;
}

/**
 * True when the ficha is the person's own account and other clinics use it too:
 * one doctor must not change contact data that the others rely on.
 */
export async function managedByPatient(
  db: Pick<Prisma.TransactionClient, "patient">,
  { patientId, clinicId }: { patientId: string; clinicId: string },
) {
  const elsewhere = { some: { clinicId: { not: clinicId } } };
  return Boolean(
    await db.patient.findFirst({
      where: {
        id: patientId,
        user: { isGuest: false },
        OR: [
          { clinicMemberships: elsewhere },
          { doctorPatients: elsewhere },
          { appointments: elsewhere },
        ],
      },
      select: { id: true },
    }),
  );
}

/** Records that a doctor takes this person as a patient. Safe to repeat. */
export async function linkDoctorPatient(
  tx: Prisma.TransactionClient,
  input: DoctorInClinic & { patientId: string; addedByUserId: string },
) {
  const { doctorId, clinicId, patientId, addedByUserId } = input;
  await tx.clinicPatient.upsert({
    where: { clinicId_patientId: { clinicId, patientId } },
    create: { clinicId, patientId, addedByUserId },
    update: { status: "ACTIVE" },
  });
  await tx.doctorPatient.upsert({
    where: {
      doctorId_patientId_clinicId: { doctorId, patientId, clinicId },
    },
    create: { doctorId, patientId, clinicId, addedByUserId },
    update: {},
  });
  const patient = await tx.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: {
      user: { select: { isGuest: true } },
      accountLink: { select: { active: true } },
    },
  });
  const active = !patient.user.isGuest || patient.accountLink?.active === true;
  await tx.patientPortalAccess.upsert({
    where: { patientId_doctorId: { patientId, doctorId } },
    create: { patientId, doctorId, clinicId, active },
    update: active ? { active } : {},
  });
}
