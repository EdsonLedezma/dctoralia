import { inflateSync } from "node:zlib";
import PDFDocument from "pdfkit";
import type { ConsentSigner } from "@prisma/client";

import {
  consentSignatureHeight,
  consentSignatureWidth,
} from "~/lib/consent-signature";

export type SignedImage = {
  signer: ConsentSigner;
  name: string;
  image: Buffer;
};

export class InvalidSignatureError extends Error {}

function paeth(left: number, up: number, upperLeft: number) {
  const estimate = left + up - upperLeft;
  if (
    Math.abs(estimate - left) <=
    Math.min(Math.abs(estimate - up), Math.abs(estimate - upperLeft))
  )
    return left;
  return Math.abs(estimate - up) <= Math.abs(estimate - upperLeft)
    ? up
    : upperLeft;
}

function hasVisibleInk(pixels: Buffer, stride: number, channels: number) {
  let previous = Buffer.alloc(stride);
  let ink = false;
  for (let offset = 0; offset < pixels.length; offset += stride + 1) {
    const filter = pixels[offset];
    if (filter === undefined || filter > 4) return false;
    const row = pixels.subarray(offset + 1, offset + 1 + stride);
    for (let i = 0; i < row.length; i++) {
      const left = row[i - channels] ?? 0;
      const up = previous[i] ?? 0;
      const upperLeft = previous[i - channels] ?? 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      if (filter === 2) predictor = up;
      if (filter === 3) predictor = Math.floor((left + up) / 2);
      if (filter === 4) predictor = paeth(left, up, upperLeft);
      row[i] = ((row[i] ?? 0) + predictor) & 255;
    }
    for (let i = 0; i < row.length; i += channels) {
      const alpha = channels === 4 ? (row[i + 3] ?? 0) : 255;
      const brightness =
        (row[i] ?? 255) + (row[i + 1] ?? 255) + (row[i + 2] ?? 255);
      if (alpha > 32 && brightness < 720) ink = true;
    }
    previous = row;
  }
  return ink;
}

export function decodeSignature(value: string) {
  const image = Buffer.from(
    value.slice("data:image/png;base64,".length),
    "base64",
  );
  const invalid = () =>
    new InvalidSignatureError("Vuelve a capturar la firma en pantalla.");
  if (
    image.length < 45 ||
    image.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
  )
    throw invalid();
  if (
    image.readUInt32BE(8) !== 13 ||
    image.toString("ascii", 12, 16) !== "IHDR"
  )
    throw invalid();

  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  const channels = image[25] === 2 ? 3 : image[25] === 6 ? 4 : 0;
  if (
    width !== consentSignatureWidth ||
    height !== consentSignatureHeight ||
    !channels ||
    image[24] !== 8 ||
    image[26] !== 0 ||
    image[27] !== 0 ||
    image[28] !== 0
  )
    throw invalid();

  const compressed: Buffer[] = [];
  let ended = false;
  for (let offset = 33; offset + 12 <= image.length; ) {
    const size = image.readUInt32BE(offset);
    const type = image.toString("ascii", offset + 4, offset + 8);
    const next = offset + 12 + size;
    if (next > image.length) throw invalid();
    if (type === "IDAT") compressed.push(image.subarray(offset + 8, next - 4));
    if (type === "IEND") {
      ended = size === 0 && next === image.length;
      break;
    }
    offset = next;
  }
  if (!ended || !compressed.length) throw invalid();
  const expectedBytes = (width * channels + 1) * height;
  try {
    const pixels = inflateSync(Buffer.concat(compressed), {
      maxOutputLength: expectedBytes,
    });
    if (
      pixels.length !== expectedBytes ||
      !hasVisibleInk(pixels, width * channels, channels)
    )
      throw invalid();
  } catch {
    throw invalid();
  }
  return image;
}

const signerLabels: Record<ConsentSigner, string> = {
  PATIENT: "Paciente",
  DOCTOR: "Médico",
  WITNESS_ONE: "Primer testigo",
  WITNESS_TWO: "Segundo testigo",
};

export async function buildConsentPdf(
  consent: {
    clinicName: string;
    location: string;
    issuedOn: string;
    patientName: string;
    doctorName: string;
    procedure: string;
    title: string;
    body: string;
  },
  signatures: SignedImage[],
) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 48, left: 48, right: 48, bottom: 48 },
    info: { Title: consent.title, Creator: "Docallia" },
  });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  void result.catch(() => undefined);
  try {
    doc.font("Helvetica-Bold").fontSize(18).text(consent.title);
    doc.moveDown().font("Helvetica").fontSize(11);
    for (const line of [
      consent.clinicName,
      `${consent.location} · ${consent.issuedOn}`,
      `Paciente: ${consent.patientName}`,
      `Médico: ${consent.doctorName}`,
      `Procedimiento: ${consent.procedure}`,
    ])
      doc.text(line);
    doc.moveDown().text(consent.body).moveDown();
    for (const signature of signatures) {
      if (doc.y + 112 > doc.page.height - doc.page.margins.bottom)
        doc.addPage();
      doc.font("Helvetica-Bold").text(signerLabels[signature.signer]);
      doc.font("Helvetica").text(signature.name);
      doc.image(signature.image, doc.page.margins.left, doc.y, {
        fit: [240, 72],
      });
      doc.y += 84;
    }
    doc.end();
  } catch (error) {
    doc.destroy();
    throw error;
  }
  return result;
}
