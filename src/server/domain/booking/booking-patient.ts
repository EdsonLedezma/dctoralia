import type { Prisma, Role } from "@prisma/client";
import { normalizeVoicePhone } from "~/server/integrations/vapi/phone-number";
import {
  accountPatientScope,
  doctorAgendaPatientScope,
} from "../patients/relationship";

type DoctorInClinic = { doctorId: string; clinicId: string };

const patientSelect = {
  id: true,
  userId: true,
  phone: true,
  user: { select: { name: true } },
} satisfies Prisma.PatientSelect;

const comparableName = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

/** Only a patient session widens what the public booking pages can reach. */
export function sessionPatientUserId(
  session: { user: { id: string; role: Role } } | null | undefined,
) {
  return session?.user.role === "PATIENT" ? session.user.id : undefined;
}

/** True when this doctor already took one of the account's fichas as a patient. */
export async function isDoctorsPatient(
  db: Prisma.TransactionClient,
  doctorId: string,
  patientUserId: string | undefined,
) {
  if (!patientUserId) return false;
  return Boolean(
    await db.doctorPatient.findFirst({
      where: { doctorId, patient: accountPatientScope(patientUserId) },
      select: { id: true },
    }),
  );
}

/**
 * Ficha that an account uses with this doctor: the one the doctor already
 * treats, then one from the same clinic, then the account's own. A ficha of
 * another clinic is never carried over.
 */
export async function accountBookingPatient(
  db: Prisma.TransactionClient,
  userId: string,
  { doctorId, clinicId }: DoctorInClinic,
) {
  const account = accountPatientScope(userId);
  const orderBy = { createdAt: "asc" } as const;
  return (
    (await db.patient.findFirst({
      where: {
        AND: [account, { doctorPatients: { some: { doctorId, clinicId } } }],
      },
      select: patientSelect,
      orderBy,
    })) ??
    (await db.patient.findFirst({
      where: {
        AND: [
          account,
          {
            OR: [{ clinicId }, { clinicMemberships: { some: { clinicId } } }],
          },
        ],
      },
      select: patientSelect,
      orderBy,
    })) ??
    (await db.patient.findUnique({ where: { userId }, select: patientSelect }))
  );
}

/**
 * Same person booking again without an account in the same clinic. Fichas with
 * an active account are excluded: a visitor cannot prove they own them.
 */
export async function reusableGuestPatient(
  db: Prisma.TransactionClient,
  clinicId: string,
  contact: { name: string; phone: string; email: string },
) {
  const email = contact.email.toLowerCase();
  const candidates = await db.patient.findMany({
    where: {
      OR: [{ clinicId }, { clinicMemberships: { some: { clinicId } } }],
      contactEmail: { equals: email, mode: "insensitive" },
      user: { isGuest: true },
      NOT: { accountLink: { active: true } },
    },
    select: { ...patientSelect, contactEmail: true },
    orderBy: { createdAt: "asc" },
  });
  return (
    candidates.find(
      (candidate) =>
        candidate.contactEmail?.toLowerCase() === email &&
        normalizeVoicePhone(candidate.phone) === contact.phone &&
        comparableName(candidate.user.name) === comparableName(contact.name),
    ) ?? null
  );
}

/** Looks only inside this doctor's agenda, so nothing leaks from other clinics. */
export async function agendaPatientWithPhone(
  db: Prisma.TransactionClient,
  scope: DoctorInClinic,
  phone: string,
) {
  const patients = await db.patient.findMany({
    where: doctorAgendaPatientScope(scope),
    select: patientSelect,
  });
  return (
    patients.find((patient) => normalizeVoicePhone(patient.phone) === phone) ??
    null
  );
}
