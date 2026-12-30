import type { PrismaClient, Role } from "@prisma/client";
import { accountPatientScope } from "~/server/domain/patients/relationship";

export async function patientArcoAccess(db: PrismaClient, userId: string, role: Role, clinicSlug?: string) {
  if (role !== "PATIENT") return [];
  return db.patientPortalAccess.findMany({
    where: {
      active: true,
      patient: accountPatientScope(userId),
      ...(clinicSlug ? { clinic: { slug: clinicSlug } } : {}),
    },
    distinct: ["clinicId", "patientId"],
    select: { patientId: true, clinicId: true, clinic: { select: { slug: true, name: true, timezone: true } } },
  });
}
