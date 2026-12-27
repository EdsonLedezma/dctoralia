import type { PrismaClient } from "@prisma/client";
import { loadSignableDocument } from "./canonical";
import {
  documentSignatureAlgorithm,
  verifyDocumentSignature,
  verifySatChain,
} from "./verification";

export async function verifyPublicDocument(
  db: PrismaClient,
  id: string,
  bundlePath?: string,
) {
  const record = await db.documentSignature.findUnique({ where: { id } });
  if (!record) return null;

  const { clinicId, type, documentId, signedAt, signerName } = record;
  const document = await loadSignableDocument(db, {
    clinicId,
    type,
    documentId,
  });
  const result = {
    type,
    signedAt,
    signerName,
    voided: document?.voided ?? false,
  };
  try {
    if (!document || record.algorithm !== documentSignatureAlgorithm)
      throw new Error();
    const identity = verifyDocumentSignature({
      ...record,
      canonical: document.canonical,
    });
    if (
      identity.rfc !== record.rfc ||
      identity.signerName !== signerName ||
      identity.serialNumber !== record.serialNumber
    ) {
      throw new Error();
    }
  } catch {
    return { ...result, status: "INVALID" as const };
  }

  try {
    const status = await verifySatChain(
      record.certificate,
      signedAt,
      bundlePath,
    );
    return { ...result, status };
  } catch {
    return { ...result, status: "CHAIN_INVALID" as const };
  }
}
