import { PdfDependencyError } from "~/server/domain/clinical/pdf-template";

export type AcceptedContract = {
  document: string;
  version: string;
  clinicName: string;
  acceptedAt: Date;
  acceptedBy: string;
  ip: string;
};

/** Renders the exact text the owner accepted plus the acceptance record. */
export async function buildProcessorContractPdf(contract: AcceptedContract): Promise<Buffer> {
  let pdf;
  try {
    pdf = await import("pdfkit");
  } catch {
    throw new PdfDependencyError("Instala PDFKit para descargar el contrato.");
  }
  const doc = new pdf.default({
    size: "A4",
    margins: { top: 56, bottom: 56, left: 56, right: 56 },
    info: { Title: `Contrato de encargo ${contract.version}`, Author: "Docallia" },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const [title, ...paragraphs] = contract.document.split("\n\n");
  doc.font("Helvetica-Bold").fontSize(16).text(title ?? "Contrato de encargo");
  doc.moveDown();
  doc.font("Helvetica").fontSize(10.5);
  for (const paragraph of paragraphs) {
    doc.text(paragraph, doc.page.margins.left, doc.y, { align: "left" });
    doc.moveDown(0.6);
  }
  doc.moveDown();
  doc.font("Helvetica-Bold").fontSize(11).text("Registro de aceptación");
  doc.font("Helvetica").fontSize(10).text([
    `Clínica: ${contract.clinicName}`,
    `Versión: ${contract.version}`,
    `Aceptado por: ${contract.acceptedBy}`,
    `Fecha: ${contract.acceptedAt.toISOString()}`,
    `Dirección IP: ${contract.ip}`,
  ].join("\n"));
  doc.end();
  return done;
}
