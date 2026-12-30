import type { Prisma, PrismaClient, Role } from "@prisma/client";

import type { WorkspaceContext } from "~/server/domain/workspaces/workspace-context";

export type ClinicalActor = {
  userId: string;
  doctorId: string;
  clinicId: string;
  workspaceRole: WorkspaceContext["membershipRole"];
};

export async function resolveClinicalActor(input: {
  db: PrismaClient;
  userId: string;
  role: Role;
  workspace: WorkspaceContext | null;
}): Promise<ClinicalActor | null> {
  if (
    input.role !== "DOCTOR" ||
    !input.workspace ||
    input.workspace.membershipRole === "RECEPTIONIST"
  ) {
    return null;
  }

  const doctor = await input.db.doctor.findUnique({
    where: { userId: input.userId },
    select: { id: true },
  });
  if (!doctor) return null;

  return {
    userId: input.userId,
    doctorId: doctor.id,
    clinicId: input.workspace.clinicId,
    workspaceRole: input.workspace.membershipRole,
  };
}

/** Access to an episode is assigned to its primary clinician in v1. */
export function careEpisodeScope(
  actor: ClinicalActor,
): Prisma.CareEpisodeWhereInput {
  return {
    clinicId: actor.clinicId,
    primaryDoctorId: actor.doctorId,
  };
}

/** Files are visible to their uploader or the clinician owning their linked care record. */
export function clinicalFileScope(
  actor: ClinicalActor,
): Prisma.ClinicalFileWhereInput {
  return {
    clinicId: actor.clinicId,
    OR: [
      { uploadedByUserId: actor.userId },
      { episode: { primaryDoctorId: actor.doctorId } },
      { encounter: { doctorId: actor.doctorId } },
    ],
  };
}

/** A doctor sees patients they added or treated in this clinic. */
export function patientClinicalScope(
  actor: ClinicalActor,
): Prisma.PatientWhereInput {
  return {
    OR: [
      {
        doctorPatients: {
          some: { clinicId: actor.clinicId, doctorId: actor.doctorId },
        },
      },
      {
        clinicMemberships: {
          some: {
            clinicId: actor.clinicId,
            addedByUserId: actor.userId,
            status: "ACTIVE",
          },
        },
      },
      {
        careEpisodes: {
          some: {
            clinicId: actor.clinicId,
            primaryDoctorId: actor.doctorId,
          },
        },
      },
      {
        appointments: {
          some: { clinicId: actor.clinicId, doctorId: actor.doctorId },
        },
      },
      {
        encounters: {
          some: { clinicId: actor.clinicId, doctorId: actor.doctorId },
        },
      },
    ],
  };
}

/** A new episode may be opened for a clinic patient or an existing patient in the doctor's agenda. */
export function patientEpisodeCreationScope(
  actor: ClinicalActor,
): Prisma.PatientWhereInput {
  return {
    OR: [
      {
        clinicMemberships: {
          some: { clinicId: actor.clinicId, status: "ACTIVE" },
        },
      },
      { clinicId: actor.clinicId },
      {
        appointments: {
          some: { clinicId: actor.clinicId, doctorId: actor.doctorId },
        },
      },
    ],
  };
}

/** A claimed guest record can share the prescription from its completed video visit. */
export function patientPrescriptionScope(
  userId: string,
): Prisma.ClinicalPrescriptionWhereInput {
  return {
    encounter: { status: "SIGNED" },
    OR: [
      { patient: { userId } },
      {
        patient: { accountLink: { userId, active: true } },
        encounter: {
          appointment: { modality: "VIDEO", status: "COMPLETED" },
        },
      },
    ],
  };
}
