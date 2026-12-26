import type { Prisma } from "@prisma/client";

import { env } from "~/env";
import { createTRPCContext } from "~/server/api/trpc";
import {
  patientClinicalScope,
  patientPrescriptionScope,
  resolveClinicalActor,
} from "./access";
import { buildClinicalDocument } from "./document-content";
import { renderClinicalDocumentPdf } from "./document-pdf";
import { readProfessionalImage } from "./professional-images";
import { resolveTimeZone } from "~/server/domain/messaging/appointment-reminders";

const documentIdentity = {
  id: true,
  clinicId: true,
  patientId: true,
  issuedAt: true,
  instructions: true,
  patient: { select: { birthDate: true, user: { select: { name: true } } } },
  doctor: {
    select: {
      license: true,
      specialty: true,
      address: true,
      city: true,
      state: true,
      phone: true,
      user: { select: { name: true } },
      professionalProfile: true,
    },
  },
  clinic: { select: { name: true, timezone: true } },
  encounter: {
    select: {
      appointment: {
        select: {
          locationAddress: true,
          locationName: true,
          location: {
            select: {
              clinicId: true,
              address: true,
              name: true,
              timezone: true,
            },
          },
        },
      },
    },
  },
} as const;

function documentError(error: string, status: number) {
  return Response.json(
    { error },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function downloadClinicalDocument(
  request: Request,
  kind: "prescription" | "order",
  id: string,
) {
  const ctx = await createTRPCContext({ headers: request.headers });
  const user = ctx.session?.user;
  if (!user?.id)
    return documentError("Inicia sesión para descargar el PDF.", 401);

  const patientDownload = user.role === "PATIENT" && kind === "prescription";
  let clinicalScope: Prisma.ClinicalOrderWhereInput &
    Prisma.ClinicalPrescriptionWhereInput = {};
  if (!patientDownload) {
    const actor = await resolveClinicalActor({
      db: ctx.db,
      userId: user.id,
      role: user.role,
      workspace: await ctx.getWorkspace(),
    });
    if (!actor) return documentError("Acceso clínico requerido.", 403);
    clinicalScope = {
      clinicId: actor.clinicId,
      doctorId: actor.doctorId,
      patient: patientClinicalScope(actor),
      encounter: { status: "SIGNED" },
    };
  }

  try {
    const record =
      kind === "prescription"
        ? await ctx.db.clinicalPrescription.findFirst({
            where: {
              id,
              ...(patientDownload
                ? patientPrescriptionScope(user.id)
                : clinicalScope),
            },
            select: {
              ...documentIdentity,
              voidedAt: true,
              voidReason: true,
              medications: {
                orderBy: { id: "asc" },
                select: {
                  name: true,
                  dose: true,
                  route: true,
                  frequency: true,
                  duration: true,
                  notes: true,
                },
              },
            },
          })
        : await ctx.db.clinicalOrder.findFirst({
            where: { id, ...clinicalScope },
            select: {
              ...documentIdentity,
              type: true,
              studies: true,
              destinationSpecialty: true,
              presumptiveDiagnosis: true,
            },
          });
    if (!record) return documentError("Documento clínico no encontrado.", 404);

    const { doctor, patient, clinic } = record;
    const appointment = record.encounter.appointment;
    const location =
      appointment?.location?.clinicId === record.clinicId
        ? appointment.location
        : null;
    const address =
      appointment?.locationAddress?.trim() ||
      location?.address?.trim() ||
      (doctor.address?.trim() &&
        [doctor.address, doctor.city, doctor.state].filter(Boolean).join(", "));
    const profile = doctor.professionalProfile;
    const { document, missing } = buildClinicalDocument({
      ...("medications" in record
        ? { ...record, kind: "prescription" as const }
        : { ...record, kind: "order" as const }),
      doctorName: doctor.user.name,
      license: doctor.license,
      specialty: doctor.specialty,
      degreeInstitution: profile?.degreeInstitution ?? null,
      specialtyLicense: profile?.specialtyLicense ?? null,
      specialtyInstitution: profile?.specialtyInstitution ?? null,
      officeName:
        appointment?.locationName?.trim() || location?.name || clinic.name,
      timeZone: resolveTimeZone(location?.timezone || clinic.timezone),
      address: address ?? null,
      phone: doctor.phone,
      patientName: patient.user.name,
      birthDate: patient.birthDate,
    });
    if (!document) {
      return documentError(
        user.role === "DOCTOR"
          ? `Faltan datos para generar el PDF: ${missing.join(", ")}.`
          : "El PDF aún no está disponible. Comunícate con tu consultorio.",
        422,
      );
    }

    const electronicSignature = await ctx.db.documentSignature.findUnique({
      where: {
        clinicId_type_documentId: {
          clinicId: record.clinicId,
          type: kind === "prescription" ? "RECETA" : "ORDEN",
          documentId: record.id,
        },
      },
      select: {
        id: true,
        signerName: true,
        rfc: true,
        serialNumber: true,
        signedAt: true,
        digest: true,
        verification: true,
      },
    });
    const [signature, logo] = await Promise.all([
      readProfessionalImage(
        document.voided || electronicSignature
          ? null
          : profile?.signaturePathname,
      ),
      readProfessionalImage(profile?.logoPathname),
    ]);
    const pdf = await renderClinicalDocumentPdf(
      document,
      { signature, logo },
      electronicSignature
        ? {
            ...electronicSignature,
            url: new URL(
              `/verificar/${electronicSignature.id}`,
              env.APP_URL ?? request.url,
            ).href,
          }
        : undefined,
    );

    await ctx.db.clinicalAuditEvent.create({
      data: {
        clinicId: record.clinicId,
        patientId: record.patientId,
        actorUserId: user.id,
        resourceType:
          kind === "prescription" ? "CLINICAL_PRESCRIPTION" : "CLINICAL_ORDER",
        resourceId: record.id,
        action:
          kind === "prescription"
            ? "CLINICAL_PRESCRIPTION_PDF_GENERATED"
            : "CLINICAL_ORDER_PDF_GENERATED",
        ...(document.voided ? { metadata: { voided: true } } : {}),
      },
    });

    const filename = kind === "prescription" ? "receta" : "orden";
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}-${document.folio}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    console.error("Could not generate clinical document PDF");
    return documentError("No se pudo generar el PDF. Inténtalo de nuevo.", 500);
  }
}
