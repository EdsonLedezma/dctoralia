import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

import type { ClinicalActor } from "./access";
import { patientClinicalScope } from "./access";
import { ClinicalWorkflowError } from "./workflows";

export const createClinicalOrderInput = z
  .object({
    encounterId: z.string().cuid(),
    presumptiveDiagnosis: z.string().trim().min(1).max(500),
    instructions: z.string().trim().max(4_000).optional(),
  })
  .and(
    z.discriminatedUnion("type", [
      z.object({
        type: z.enum(["LABORATORIO", "IMAGEN"]),
        studies: z.array(z.string().trim().min(1).max(250)).min(1).max(20),
      }),
      z.object({
        type: z.literal("REFERENCIA"),
        destinationSpecialty: z.string().trim().min(1).max(160),
      }),
    ]),
  );

export async function createClinicalOrder(
  db: PrismaClient,
  actor: ClinicalActor,
  input: z.infer<typeof createClinicalOrderInput>,
) {
  const encounter = await db.clinicalEncounter.findFirst({
    where: {
      id: input.encounterId,
      clinicId: actor.clinicId,
      doctorId: actor.doctorId,
      authoredByUserId: actor.userId,
      status: "SIGNED",
      patient: patientClinicalScope(actor),
    },
    select: { id: true, patientId: true },
  });
  if (!encounter) {
    throw new ClinicalWorkflowError(
      "INVALID_STATE",
      "Solo puedes crear órdenes para consultas que hayas firmado.",
    );
  }

  return db.$transaction(async (tx) => {
    const order = await tx.clinicalOrder.create({
      data: {
        clinicId: actor.clinicId,
        doctorId: actor.doctorId,
        patientId: encounter.patientId,
        encounterId: encounter.id,
        type: input.type,
        studies: input.type === "REFERENCIA" ? [] : input.studies,
        destinationSpecialty:
          input.type === "REFERENCIA" ? input.destinationSpecialty : null,
        presumptiveDiagnosis: input.presumptiveDiagnosis,
        instructions: input.instructions || null,
      },
    });
    await tx.clinicalAuditEvent.create({
      data: {
        clinicId: order.clinicId,
        patientId: order.patientId,
        actorUserId: actor.userId,
        resourceType: "CLINICAL_ORDER",
        resourceId: order.id,
        action: "CLINICAL_ORDER_ISSUED",
      },
    });
    return order;
  });
}
