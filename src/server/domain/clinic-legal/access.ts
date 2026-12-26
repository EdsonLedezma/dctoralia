import type { PrismaClient, Role } from "@prisma/client";
import { patientSelfScopeForActor } from "~/server/domain/authorization/access-policy";

export async function patientArcoAccess(db: PrismaClient, userId: string, role: Role, clinicSlug?: string) {
  const patient = role === "PATIENT" ? patientSelfScopeForActor({ id: userId, role }) : null;
  if (!patient) return [];
  return db.patientPortalAccess.findMany({
    where: {
      active: true,
      patient,
      ...(clinicSlug ? { clinic: { slug: clinicSlug } } : {}),
    },
    distinct: ["clinicId", "patientId"],
    select: { patientId: true, clinicId: true, clinic: { select: { slug: true, name: true, timezone: true } } },
  });
}
