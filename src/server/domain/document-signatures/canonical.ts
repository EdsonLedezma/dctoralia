import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { SignatureDocumentType } from "~/lib/document-signatures";

type JsonValue =
  | null
  | string
  | boolean
  | number
  | JsonValue[]
  | { [key: string]: JsonValue };

export function canonicalJson(value: JsonValue): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key]!)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function documentDigest(canonical: string) {
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

const identity = {
  id: true,
  clinicId: true,
  patientId: true,
  doctorId: true,
} as const;
const issuance = {
  ...identity,
  encounterId: true,
  issuedAt: true,
  instructions: true,
} as const;

export async function loadSignableDocument(
  db: Pick<
    Prisma.TransactionClient,
    "clinicalEncounter" | "clinicalPrescription" | "clinicalOrder"
  >,
  reference: {
    clinicId: string;
    type: SignatureDocumentType;
    documentId: string;
    doctorId?: string;
  },
) {
  const { clinicId, type, documentId, doctorId } = reference;
  const where = { clinicId, id: documentId, ...(doctorId ? { doctorId } : {}) };
  const signed = {
    status: "SIGNED",
    clinicId,
    ...(doctorId ? { doctorId } : {}),
  } as const;

  switch (type) {
    case "NOTA": {
      const row = await db.clinicalEncounter.findFirst({
        where: { ...where, ...signed },
        select: {
          ...identity,
          episodeId: true,
          authoredByUserId: true,
          encounterAt: true,
          signedAt: true,
          chiefComplaint: true,
          subjective: true,
          objective: true,
          assessment: true,
          plan: true,
          patientSummary: true,
          diagnoses: {
            orderBy: { code: "asc" },
            select: { code: true, description: true, isPrimary: true },
          },
        },
      });
      if (!row?.signedAt) return null;
      const { encounterAt, signedAt, ...content } = row;
      return {
        canonical: canonicalJson({
          version: 1,
          type,
          ...content,
          encounterAt: encounterAt.toISOString(),
          signedAt: signedAt.toISOString(),
        }),
        patientId: row.patientId,
        voided: false,
      };
    }
    case "RECETA": {
      const row = await db.clinicalPrescription.findFirst({
        where: { ...where, encounter: signed },
        select: {
          ...issuance,
          issuedByUserId: true,
          voidedAt: true,
          medications: {
            orderBy: { id: "asc" },
            select: {
              id: true,
              name: true,
              dose: true,
              route: true,
              frequency: true,
              duration: true,
              notes: true,
            },
          },
        },
      });
      if (!row) return null;
      const { voidedAt, issuedAt, ...content } = row;
      return {
        canonical: canonicalJson({
          version: 1,
          type,
          ...content,
          issuedAt: issuedAt.toISOString(),
        }),
        patientId: row.patientId,
        voided: Boolean(voidedAt),
      };
    }
    case "ORDEN": {
      const row = await db.clinicalOrder.findFirst({
        where: { ...where, encounter: signed },
        select: {
          ...issuance,
          type: true,
          studies: true,
          destinationSpecialty: true,
          presumptiveDiagnosis: true,
        },
      });
      if (!row) return null;
      const { type: orderType, issuedAt, ...content } = row;
      return {
        canonical: canonicalJson({
          version: 1,
          type,
          ...content,
          orderType,
          issuedAt: issuedAt.toISOString(),
        }),
        patientId: row.patientId,
        voided: false,
      };
    }
  }
}
