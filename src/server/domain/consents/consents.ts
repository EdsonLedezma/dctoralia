import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { del, put } from "@vercel/blob";
import type { z } from "zod";

import { env } from "~/env";
import {
  patientClinicalScope,
  type ClinicalActor,
} from "~/server/domain/clinical/access";
import { resolveTimeZone } from "~/server/domain/messaging/appointment-reminders";
import { buildConsentPdf, decodeSignature, type SignedImage } from "./pdf";
import type { createConsentInput, signConsentInput } from "./schemas";
import { renderConsentTemplate } from "./template";

export class ConsentError extends Error {
  constructor(
    readonly code: "NOT_FOUND" | "INVALID_RELATIONSHIP" | "STORAGE_UNAVAILABLE",
    message: string,
  ) {
    super(message);
  }
}

export function consentScope(actor: ClinicalActor) {
  return { clinicId: actor.clinicId, doctorId: actor.doctorId };
}

export async function createConsent(
  db: PrismaClient,
  actor: ClinicalActor,
  clinic: { name: string; timezone: string },
  input: z.infer<typeof createConsentInput>,
) {
  return db.$transaction(async (tx) => {
    const [patient, doctor, template, encounter] = await Promise.all([
      tx.patient.findFirst({
        where: { id: input.patientId, ...patientClinicalScope(actor) },
        select: { user: { select: { name: true } } },
      }),
      tx.user.findUnique({
        where: { id: actor.userId },
        select: { name: true },
      }),
      tx.consentTemplate.findFirst({
        where: { id: input.templateId, clinicId: actor.clinicId },
      }),
      input.encounterId
        ? tx.clinicalEncounter.findFirst({
            where: {
              id: input.encounterId,
              patientId: input.patientId,
              ...consentScope(actor),
            },
            select: { id: true },
          })
        : null,
    ]);
    if (!patient || !doctor || !template)
      throw new ConsentError(
        "NOT_FOUND",
        "Paciente o plantilla no disponible en este consultorio.",
      );
    if (input.encounterId && !encounter)
      throw new ConsentError(
        "INVALID_RELATIONSHIP",
        "La consulta no pertenece a este expediente.",
      );
    const issuedOn = new Intl.DateTimeFormat("es-MX", {
      timeZone: resolveTimeZone(clinic.timezone),
      dateStyle: "long",
    }).format(new Date());
    const variables = {
      paciente: patient.user.name,
      doctor: doctor.name,
      procedimiento: input.procedure,
      fecha: issuedOn,
    };
    const consent = await tx.informedConsent.create({
      data: {
        ...input,
        ...consentScope(actor),
        title: renderConsentTemplate(template.title, variables),
        body: renderConsentTemplate(template.body, variables),
        clinicName: clinic.name,
        patientName: variables.paciente,
        doctorName: variables.doctor,
        issuedOn,
      },
    });
    await tx.clinicalAuditEvent.create({
      data: {
        clinicId: actor.clinicId,
        patientId: input.patientId,
        actorUserId: actor.userId,
        resourceType: "INFORMED_CONSENT",
        resourceId: consent.id,
        action: "INFORMED_CONSENT_CREATED",
      },
    });
    return consent;
  });
}

export async function signConsent(
  db: PrismaClient,
  actor: ClinicalActor,
  input: z.infer<typeof signConsentInput>,
) {
  const scope = {
    id: input.consentId,
    ...consentScope(actor),
    patient: patientClinicalScope(actor),
  };
  const consent = await db.informedConsent.findFirst({ where: scope });
  if (!consent)
    throw new ConsentError("NOT_FOUND", "Consentimiento no disponible.");
  if (consent.signedAt && consent.pdfFileId)
    return { pdfFileId: consent.pdfFileId };

  const localToken =
    env.NODE_ENV === "production" ? undefined : env.CLINICAL_READ_WRITE_TOKEN;
  if (!(env.VERCEL_OIDC_TOKEN && env.CLINICAL_STORE_ID) && !localToken)
    throw new ConsentError(
      "STORAGE_UNAVAILABLE",
      "Configura el almacenamiento privado del expediente para firmar.",
    );
  const storage = {
    token: localToken,
    oidcToken: env.VERCEL_OIDC_TOKEN,
    storeId: env.CLINICAL_STORE_ID,
  };
  const signatures: SignedImage[] = [
    {
      signer: "PATIENT",
      name: consent.patientName,
      image: decodeSignature(input.patientSignature),
    },
    {
      signer: "DOCTOR",
      name: consent.doctorName,
      image: decodeSignature(input.doctorSignature),
    },
    ...input.witnesses.map(
      ({ name, signature }, index): SignedImage => ({
        signer: index === 0 ? "WITNESS_ONE" : "WITNESS_TWO",
        name,
        image: decodeSignature(signature),
      }),
    ),
  ];
  const pdf = await buildConsentPdf(consent, signatures);
  const signedAt = new Date();
  const artifactFolder = `clinical/consents/${randomUUID()}`;
  const { patientId, encounterId } = consent;
  const uploaded: string[] = [];
  let committed = false;
  async function upload(filename: string, mediaType: string, bytes: Buffer) {
    const blobPathname = `${artifactFolder}/${filename}`;
    uploaded.push(blobPathname);
    await put(blobPathname, bytes, {
      ...storage,
      access: "private",
      contentType: mediaType,
      allowOverwrite: false,
      addRandomSuffix: false,
    });
    return {
      clinicId: actor.clinicId,
      patientId,
      encounterId,
      uploadedByUserId: actor.userId,
      category: "CONSENT" as const,
      originalFilename: filename,
      blobPathname,
      mediaType,
      sizeBytes: bytes.length,
    };
  }
  try {
    const signatureFiles: {
      signature: SignedImage;
      file: Awaited<ReturnType<typeof upload>>;
    }[] = [];
    for (const signature of signatures) {
      const file = await upload(
        `firma-${signature.signer.toLowerCase()}.png`,
        "image/png",
        signature.image,
      );
      signatureFiles.push({ signature, file });
    }
    const pdfMetadata = await upload(
      "consentimiento-firmado.pdf",
      "application/pdf",
      pdf,
    );
    const result = await db.$transaction(async (tx) => {
      // Acquire the draft row before writing files and signatures to avoid concurrent signings.
      const lock = await tx.informedConsent.updateMany({
        where: { ...scope, signedAt: null },
        data: { signedAt: null },
      });
      if (lock.count !== 1) {
        const signed = await tx.informedConsent.findFirst({
          where: scope,
          select: { pdfFileId: true },
        });
        if (signed?.pdfFileId)
          return { pdfFileId: signed.pdfFileId, created: false };
        throw new ConsentError("NOT_FOUND", "Consentimiento no disponible.");
      }
      for (const { file, signature } of signatureFiles) {
        const stored = await tx.clinicalFile.create({
          data: file,
          select: { id: true },
        });
        await tx.consentSignature.create({
          data: {
            consentId: consent.id,
            signer: signature.signer,
            name: signature.name,
            fileId: stored.id,
          },
        });
      }
      const pdfFile = await tx.clinicalFile.create({
        data: pdfMetadata,
        select: { id: true },
      });
      await tx.informedConsent.update({
        where: { id: consent.id },
        data: { signedAt, pdfFileId: pdfFile.id },
      });
      await tx.clinicalAuditEvent.create({
        data: {
          clinicId: actor.clinicId,
          patientId: consent.patientId,
          actorUserId: actor.userId,
          resourceType: "INFORMED_CONSENT",
          resourceId: consent.id,
          action: "INFORMED_CONSENT_SIGNED",
          metadata: { witnessCount: input.witnesses.length },
        },
      });
      return { pdfFileId: pdfFile.id, created: true };
    });
    committed = result.created;
    return { pdfFileId: result.pdfFileId };
  } finally {
    if (!committed && uploaded.length) {
      try {
        // Keep files if a commit succeeded but its acknowledgement was lost.
        const referenced = await db.clinicalFile.count({
          where: { blobPathname: { in: uploaded } },
        });
        if (!referenced) await del(uploaded, storage);
      } catch {
        console.error("Unable to clean up unreferenced consent artifacts");
      }
    }
  }
}
