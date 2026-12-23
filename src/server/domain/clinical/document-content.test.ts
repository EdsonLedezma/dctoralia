import { inflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { buildClinicalDocument } from "./document-content";
import { renderClinicalDocumentPdf } from "./document-pdf";

const prescription = {
  kind: "prescription",
  id: "clx0123456789abcdefghijkl",
  issuedAt: new Date("2026-12-23T03:00:00Z"),
  timeZone: "America/Chihuahua",
  doctorName: "Elena López",
  license: "7654321",
  degreeInstitution: "Universidad Autónoma",
  specialty: "Pediatría",
  specialtyLicense: "1234567",
  specialtyInstitution: "Universidad Nacional",
  officeName: "Clínica Norte",
  address: "Calle Ejemplo 123, Chihuahua",
  phone: "6145551234",
  patientName: "Ana Pérez",
  birthDate: new Date("2016-12-23T00:00:00Z"),
  medications: [
    {
      name: "Medicamento de prueba",
      dose: "5 mL (solución)",
      route: "Oral",
      frequency: "Una vez al día",
      duration: "Cinco días",
      notes: "Tomar con alimentos",
    },
    {
      name: "Otro medicamento",
      dose: "Una cápsula",
      route: "Oral",
      frequency: "Cada 12 horas",
      duration: "Una semana",
      notes: null,
    },
  ],
  instructions: "Indicaciones generales de prueba",
  voidedAt: null,
  voidReason: null,
} as const;
const input = { ...prescription, medications: [...prescription.medications] };

/** Decode the PDFKit text operators in page content streams. */
function pdfPageText(pdf: Buffer) {
  return Array.from(
    pdf.toString("latin1").matchAll(/stream\r?\n([^]*?)\r?\nendstream/g),
  ).flatMap(([, stream]) => {
    if (!stream) return [];
    let operators: string;
    try {
      operators = inflateSync(Buffer.from(stream, "latin1")).toString();
    } catch {
      return [];
    }
    const lines = Array.from(operators.matchAll(/\[(.*?)\]\s*TJ/g)).map(
      ([, line]) =>
        Array.from((line ?? "").matchAll(/<([a-f\d]+)>/gi), ([, hex]) =>
          Buffer.from(hex ?? "", "hex").toString("latin1"),
        ).join(""),
    );
    return lines.length ? [lines.join("\n")] : [];
  });
}

describe("PDF de receta y órdenes", () => {
  it("imprime el encabezado legal, el folio, edad a la emisión y cada medicamento", async () => {
    const { document, missing } = buildClinicalDocument(input);
    expect(missing).toEqual([]);
    if (!document) throw new Error("Receta incompleta en la prueba.");

    const image = await sharp({
      create: { width: 8, height: 4, channels: 3, background: "black" },
    })
      .jpeg()
      .toBuffer();
    const pdf = await renderClinicalDocumentPdf(document, {
      logo: image,
      signature: image,
    });
    expect(pdf.toString("latin1")).toContain("/MediaBox [0 0 612 792]");
    expect(pdf.toString("latin1").match(/\/Subtype \/Image/g)).toHaveLength(2);
    const text = pdfPageText(pdf).join("\n");
    for (const field of [
      "Receta médica",
      "Folio ABCDEFGHIJKL",
      "Elena López",
      "Cédula profesional: 7654321",
      "Institución que expidió el título: Universidad Autónoma",
      "Especialidad: Pediatría",
      "Cédula de especialidad: 1234567",
      "Institución de especialidad: Universidad Nacional",
      "Clínica Norte",
      "Calle Ejemplo 123, Chihuahua",
      "Teléfono: 6145551234",
      "22 de diciembre de 2026",
      "Paciente: Ana Pérez",
      "Edad: 9 años",
      "Fecha de nacimiento: 2016-12-23",
      "Medicamento de prueba",
      "Otro medicamento",
      "Dosis y presentación: 5 mL (solución)",
      "Vía: Oral",
      "Frecuencia: Una vez al día",
      "Duración: Cinco días",
      "Indicaciones: Tomar con alimentos",
      "Indicaciones generales de prueba",
      "Firma autógrafa del médico",
      "Imagen de la firma",
    ])
      expect(text).toContain(field);
  });

  it("marca todas las páginas de una receta anulada, incluso con medicamentos heredados", async () => {
    const { document } = buildClinicalDocument({
      ...input,
      medications: [
        {
          ...prescription.medications[0],
          route: null,
          duration: null,
          notes: "Texto de prueba. ".repeat(500),
        },
      ],
      voidedAt: new Date("2026-12-24T03:00:00Z"),
      voidReason: "Se corrigió la indicación",
    });
    if (!document) throw new Error("Receta incompleta en la prueba.");
    const pages = pdfPageText(await renderClinicalDocumentPdf(document));
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page).toContain("ANULADA");
      expect(page).not.toContain("Firma autógrafa");
    }
    expect(pages.join("\n")).toContain("Se corrigió la indicación");
  });

  it("identifica la institución del título y los campos obligatorios faltantes", () => {
    expect(
      buildClinicalDocument({
        ...input,
        degreeInstitution: " ",
        address: null,
        specialtyInstitution: null,
        medications: [
          { ...prescription.medications[0], route: null, duration: null },
        ],
      }),
    ).toEqual({
      missing: [
        "institución que expidió el título",
        "domicilio del consultorio",
        "vía del medicamento 1",
        "duración del medicamento 1",
        "institución de especialidad",
      ],
      document: null,
    });
  });

  it.each([
    {
      type: "LABORATORIO",
      title: "Orden de laboratorio",
      studies: ["Estudio de laboratorio"],
      destinationSpecialty: null,
    },
    {
      type: "IMAGEN",
      title: "Orden de imagen",
      studies: ["Estudio de imagen"],
      destinationSpecialty: null,
    },
    {
      type: "REFERENCIA",
      title: "Referencia médica",
      studies: [],
      destinationSpecialty: "Cardiología",
    },
  ] as const)(
    "imprime $title con diagnóstico y el encabezado compartido",
    async ({ type, studies, destinationSpecialty, title }) => {
      const { document } = buildClinicalDocument({
        ...input,
        kind: "order",
        type,
        studies: [...studies],
        destinationSpecialty,
        presumptiveDiagnosis: "Diagnóstico de prueba",
      });
      if (!document) throw new Error("Orden incompleta en la prueba.");
      const text = pdfPageText(await renderClinicalDocumentPdf(document)).join(
        "\n",
      );
      expect(text).toContain(title);
      expect(text).toContain(
        "Institución que expidió el título: Universidad Autónoma",
      );
      expect(text).toContain(destinationSpecialty ?? studies[0]);
      expect(text).toContain("Diagnóstico de prueba");
    },
  );
});
