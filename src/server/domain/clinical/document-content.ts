import type { ClinicalOrderType } from "@prisma/client";

import { clinicalOrderLabels } from "~/lib/clinical-documents";

type DocumentIdentity = {
  id: string;
  issuedAt: Date;
  timeZone: string;
  doctorName: string | null;
  license: string;
  degreeInstitution: string | null;
  specialty: string;
  specialtyLicense: string | null;
  specialtyInstitution: string | null;
  officeName: string;
  address: string | null;
  phone: string;
  patientName: string | null;
  birthDate: Date | null;
};

type PrescriptionDocument = {
  kind: "prescription";
  voidedAt: Date | null;
  voidReason: string | null;
  medications: {
    name: string;
    dose: string;
    route: string | null;
    frequency: string;
    duration: string | null;
    notes: string | null;
  }[];
};

type OrderDocument = {
  kind: "order";
  type: ClinicalOrderType;
  studies: string[];
  destinationSpecialty: string | null;
  presumptiveDiagnosis: string;
};

type DocumentInput = DocumentIdentity &
  (PrescriptionDocument | OrderDocument) & {
    instructions: string | null;
  };

function ageAtIssue(birthDate: Date | null, issueDay: string) {
  if (!birthDate) return null;
  const birthDay = birthDate.toISOString().slice(0, 10);
  if (birthDay > issueDay) return null;
  const years = Number(issueDay.slice(0, 4)) - birthDate.getUTCFullYear();
  return years - Number(issueDay.slice(5) < birthDay.slice(5));
}

export function buildClinicalDocument(input: DocumentInput) {
  const issueDay = new Intl.DateTimeFormat("sv-SE", {
    timeZone: input.timeZone,
    dateStyle: "short",
  }).format(input.issuedAt);
  const issueDate = new Intl.DateTimeFormat("es-MX", {
    timeZone: input.timeZone,
    dateStyle: "long",
  }).format(input.issuedAt);
  const age = ageAtIssue(input.birthDate, issueDay);
  const required = [
    [input.doctorName, "nombre del médico"],
    [input.license, "cédula profesional"],
    [input.degreeInstitution, "institución que expidió el título"],
    [input.address, "domicilio del consultorio"],
    [input.phone, "teléfono del consultorio"],
    [input.patientName, "nombre del paciente"],
  ];
  const missing = required.flatMap(([value, label]) =>
    !value?.trim() && label ? [label] : [],
  );
  const voided = input.kind === "prescription" && Boolean(input.voidedAt);

  if (input.kind === "prescription" && !voided) {
    if (!input.medications.length) missing.push("medicamentos de la receta");
    for (const [index, medication] of input.medications.entries()) {
      if (!medication.route?.trim())
        missing.push(`vía del medicamento ${index + 1}`);
      if (!medication.duration?.trim())
        missing.push(`duración del medicamento ${index + 1}`);
    }
  }
  if (input.specialtyLicense?.trim() && !input.specialtyInstitution?.trim()) {
    missing.push("institución de especialidad");
  }

  if (missing.length) return { missing, document: null };

  const header = [
    `Cédula profesional: ${input.license}`,
    `Institución que expidió el título: ${input.degreeInstitution}`,
    input.specialty && `Especialidad: ${input.specialty}`,
    input.specialtyLicense &&
      `Cédula de especialidad: ${input.specialtyLicense}`,
    input.specialtyInstitution &&
      `Institución de especialidad: ${input.specialtyInstitution}`,
    input.officeName,
    `Domicilio: ${input.address}`,
    `Teléfono: ${input.phone}`,
  ].filter((value): value is string => Boolean(value));

  const sections =
    input.kind === "prescription"
      ? input.medications.map((medication) => ({
          title: medication.name,
          lines: [
            `Dosis y presentación: ${medication.dose}`,
            `Vía: ${medication.route || "No registrada"}`,
            `Frecuencia: ${medication.frequency}`,
            `Duración: ${medication.duration || "No registrada"}`,
            ...(medication.notes ? [`Indicaciones: ${medication.notes}`] : []),
          ],
        }))
      : [
          input.type === "REFERENCIA"
            ? {
                title: "Especialidad de destino",
                lines: [input.destinationSpecialty ?? ""],
              }
            : { title: "Estudios solicitados", lines: input.studies },
          {
            title: "Diagnóstico presuntivo",
            lines: [input.presumptiveDiagnosis],
          },
        ];

  if (input.instructions)
    sections.push({ title: "Indicaciones", lines: [input.instructions] });
  if (input.kind === "prescription" && voided && input.voidReason) {
    sections.push({ title: "Motivo de anulación", lines: [input.voidReason] });
  }
  return {
    missing,
    document: {
      title:
        input.kind === "prescription"
          ? "Receta médica"
          : clinicalOrderLabels[input.type],
      folio: input.id.slice(-12).toUpperCase(),
      doctorName: input.doctorName ?? "",
      header,
      issueDate,
      patientName: input.patientName ?? "",
      patientBirthDate: input.birthDate?.toISOString().slice(0, 10),
      patientAge: age === null ? "No registrada" : `${age} años`,
      voided,
      sections,
    },
  };
}

export type ClinicalDocumentContent = NonNullable<
  ReturnType<typeof buildClinicalDocument>["document"]
>;
