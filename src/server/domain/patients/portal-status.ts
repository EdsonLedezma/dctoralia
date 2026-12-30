import type { Prisma } from "@prisma/client";

/** Fields that tell a doctor whether this person is their patient and can sign in. */
export function portalStatusSelect({
  doctorId,
  clinicId,
}: {
  doctorId?: string;
  clinicId: string;
}) {
  const byDoctor = { clinicId, ...(doctorId ? { doctorId } : {}) };
  return {
    accountLink: { select: { active: true } },
    doctorPatients: { where: byDoctor, select: { doctorId: true } },
    portalInvitations: {
      where: byDoctor,
      select: { doctorId: true },
      distinct: ["doctorId"],
    },
  } satisfies Prisma.PatientSelect;
}

type PortalStatusRow = {
  user: { isGuest: boolean };
  accountLink: { active: boolean } | null;
  doctorPatients: { doctorId: string }[];
  portalInvitations: { doctorId: string }[];
};

export type PortalStatus = {
  isPatient: boolean;
  portalActive: boolean;
  invited: boolean;
};

export function portalStatus(
  patient: PortalStatusRow,
  doctorId: string,
): PortalStatus {
  return {
    isPatient: patient.doctorPatients.some(
      (link) => link.doctorId === doctorId,
    ),
    portalActive: !patient.user.isGuest || patient.accountLink?.active === true,
    invited: patient.portalInvitations.some(
      (invitation) => invitation.doctorId === doctorId,
    ),
  };
}
