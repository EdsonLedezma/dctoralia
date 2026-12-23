import PDFDocument from "pdfkit";

import type { ClinicalDocumentContent } from "./document-content";

export async function renderClinicalDocumentPdf(
  content: ClinicalDocumentContent,
  images: { signature?: Buffer; logo?: Buffer } = {},
) {
  const margin = 48;
  const doc = new PDFDocument({
    size: "LETTER",
    margins: { top: 66, bottom: margin, left: margin, right: margin },
    bufferPages: true,
    info: { Title: content.title, Creator: "Dopilot" },
  });
  const width = doc.page.width - 2 * margin;
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  void result.catch(() => undefined);

  const write = (text: string, size = 10, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
    doc.text(text, margin, doc.y, { width, paragraphGap: 3, lineGap: 2 });
  };
  const room = (points: number) => {
    if (doc.y + points > doc.page.height - margin) doc.addPage();
  };

  try {
    if (images.logo) {
      doc.image(images.logo, margin, doc.y, { fit: [150, 54] });
      doc.y += 64;
    }
    write(content.doctorName, 18, true);
    for (const line of content.header) write(line);
    doc.moveDown();
    write(content.title, 20, true);
    write(`Emisión: ${content.issueDate}`);
    write(`Paciente: ${content.patientName}`, 11, true);
    write(`Edad: ${content.patientAge}`);
    if (content.patientBirthDate)
      write(`Fecha de nacimiento: ${content.patientBirthDate}`);

    for (const section of content.sections) {
      room(58);
      doc.moveDown();
      write(section.title, 12, true);
      for (const line of section.lines) write(line);
    }

    if (!content.voided) {
      room(108);
      doc.y += 16;
      if (images.signature) {
        doc.image(images.signature, margin + 230, doc.y, { fit: [190, 49] });
      }
      doc.y += 52;
      const labelY = doc.y + 4;
      doc
        .moveTo(margin, doc.y)
        .lineTo(margin + 190, doc.y)
        .stroke();
      doc.font("Helvetica").fontSize(9);
      doc.text("Firma autógrafa del médico", margin, labelY, { width: 190 });
      if (images.signature) {
        doc.text("Imagen de la firma", margin + 230, labelY, { width: 190 });
      }
    }

    const pages = doc.bufferedPageRange();
    for (let page = pages.start; page < pages.start + pages.count; page++) {
      doc.switchToPage(page);
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(
          content.voided
            ? `ANULADA  |  Folio ${content.folio}`
            : `Folio ${content.folio}`,
          margin,
          34,
          { width, lineBreak: false },
        );
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(`${page + 1} / ${pages.count}`, margin, 34, {
          width,
          align: "right",
          lineBreak: false,
        });
    }

    doc.end();
    return await result;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
