import type { PrismaClient } from "@prisma/client";
import { agendaPatientWithPhone } from "~/server/domain/booking/booking-patient";
import {
  issuePortalInvitation,
  type PortalInvitationResult,
} from "~/server/domain/patient-portal/invite";
import { recordWhatsappConsent } from "./message-consent";
import { doctorAgendaPatientScope, linkDoctorPatient } from "./relationship";

type Actor = { userId: string; doctorId: string; clinicId: string };

export class PatientActionError extends Error {
  constructor(
    readonly code: "POSSIBLE_DUPLICATE" | "PATIENT_NOT_FOUND",
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function registerPatient(
  db: PrismaClient,
  actor: Actor,
  input: {
    name: string;
    phone: string;
    email?: string;
    birthDate?: Date;
    gender?: string;
    address?: string;
    contactConsent: boolean;
    sendInvitation: boolean;
    allowDuplicate?: boolean;
  },
): Promise<{ patientId: string; invitation: PortalInvitationResult | null }> {
  const { userId, doctorId, clinicId } = actor;
  return db.$transaction(async (tx) => {
    // One registration per doctor at a time, so a repeated request sees the first.
    await tx.$queryRaw`SELECT "id" FROM "Doctor" WHERE "id" = ${doctorId} FOR NO KEY UPDATE`;
    const duplicate = input.allowDuplicate
      ? null
      : await agendaPatientWithPhone(tx, { doctorId, clinicId }, input.phone);
    if (duplicate)
      throw new PatientActionError(
        "POSSIBLE_DUPLICATE",
        `Ese teléfono ya está en la ficha de ${duplicate.user.name}.`,
        409,
      );
    const patient = await tx.patient.create({
      data: {
        phone: input.phone,
        contactEmail: input.email,
        birthDate: input.birthDate,
        gender: input.gender,
        address: input.address,
        clinic: { connect: { id: clinicId } },
        user: {
          create: {
            name: input.name,
            phone: input.phone,
            role: "PATIENT",
            isGuest: true,
          },
        },
      },
      select: { id: true },
    });
    const patientId = patient.id;
    if (input.contactConsent)
      await recordWhatsappConsent(tx, { patientId, clinicId });
    await linkDoctorPatient(tx, {
      doctorId,
      clinicId,
      patientId,
      addedByUserId: userId,
    });
    await tx.clinicalAuditEvent.create({
      data: {
        clinicId,
        patientId,
        actorUserId: userId,
        resourceType: "PATIENT_PROFILE",
        resourceId: patientId,
        action: "PATIENT_REGISTERED",
        metadata: { doctorId, contactConsent: input.contactConsent },
      },
    });
    return {
      patientId,
      invitation: input.sendInvitation
        ? await issuePortalInvitation(tx, {
            patientId,
            doctorId,
            clinicId,
            actorUserId: userId,
          })
        : null,
    };
  });
}

/** Turns someone already in this doctor's agenda into their patient. */
export async function adoptPatient(
  db: PrismaClient,
  actor: Actor,
  input: {
    patientId: string;
    sendInvitation: boolean;
    contactConsent?: boolean;
  },
): Promise<{ invitation: PortalInvitationResult | null }> {
  const { userId, doctorId, clinicId } = actor;
  const { patientId } = input;
  return db.$transaction(async (tx) => {
    const patient = await tx.patient.findFirst({
      where: {
        AND: [
          { id: patientId },
          doctorAgendaPatientScope({ doctorId, clinicId }),
        ],
      },
      select: { id: true },
    });
    if (!patient)
      throw new PatientActionError(
        "PATIENT_NOT_FOUND",
        "Esta persona no está en la agenda del doctor.",
        404,
      );
    if (input.contactConsent)
      await recordWhatsappConsent(tx, { patientId, clinicId });
    await linkDoctorPatient(tx, {
      doctorId,
      clinicId,
      patientId,
      addedByUserId: userId,
    });
    await tx.clinicalAuditEvent.create({
      data: {
        clinicId,
        patientId,
        actorUserId: userId,
        resourceType: "PATIENT_PROFILE",
        resourceId: patientId,
        action: "PATIENT_ADOPTED",
        metadata: { doctorId, contactConsent: input.contactConsent === true },
      },
    });
    return {
      invitation: input.sendInvitation
        ? await issuePortalInvitation(tx, {
            patientId,
            doctorId,
            clinicId,
            actorUserId: userId,
          })
        : null,
    };
  });
}

export async function invitePatient(
  db: PrismaClient,
  { userId, doctorId, clinicId }: Actor,
  input: { patientId: string; contactConsent?: boolean },
): Promise<{ invitation: PortalInvitationResult }> {
  const { patientId } = input;
  return db.$transaction(async (tx) => {
    const link = await tx.doctorPatient.findUnique({
      where: {
        doctorId_patientId_clinicId: { doctorId, patientId, clinicId },
      },
      select: { id: true },
    });
    if (!link)
      throw new PatientActionError(
        "PATIENT_NOT_FOUND",
        "Esta persona aún no es paciente del doctor.",
        404,
      );
    if (input.contactConsent)
      await recordWhatsappConsent(tx, { patientId, clinicId });
    return {
      invitation: await issuePortalInvitation(tx, {
        patientId,
        doctorId,
        clinicId,
        actorUserId: userId,
      }),
    };
  });
}
