import { deflateSync, crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";

import {
  consentSignatureHeight,
  consentSignatureWidth,
} from "~/lib/consent-signature";
import { buildConsentPdf, decodeSignature } from "./pdf";

function pngChunk(type: string, data: Buffer) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length);
  header.write(type, 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4), data])));
  return Buffer.concat([header, data, crc]);
}

function signatureFixture({ ink = true, rows = consentSignatureHeight } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(consentSignatureWidth);
  header.writeUInt32BE(consentSignatureHeight, 4);
  header[8] = 8;
  header[9] = 6;
  const pixels = Buffer.alloc((1 + consentSignatureWidth * 4) * rows);
  if (ink) pixels[4] = 255;
  const png = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  return "data:image/png;base64," + png.toString("base64");
}

describe("firmas en el PDF del consentimiento", () => {
  it("requires visible ink and bounds the decompressed PNG size", () => {
    expect(() => decodeSignature(signatureFixture({ ink: false }))).toThrow(
      /capturar/,
    );
    expect(() =>
      decodeSignature(signatureFixture({ rows: consentSignatureHeight + 1 })),
    ).toThrow(/capturar/);
    expect(() => decodeSignature("data:image/png;base64,invalid")).toThrow(
      /capturar/,
    );
    expect(
      decodeSignature(signatureFixture()).subarray(0, 4).toString("hex"),
    ).toBe("89504e47");
  });

  it("embeds the patient and clinician images in the generated PDF", async () => {
    const image = decodeSignature(signatureFixture());
    const result = await buildConsentPdf(
      {
        clinicName: "Consultorio de prueba",
        location: "Ciudad de México",
        issuedOn: "23 de diciembre de 2026",
        patientName: "Paciente de prueba",
        doctorName: "Médico de prueba",
        procedure: "Procedimiento de prueba",
        title: "Consentimiento informado",
        body: "Texto revisado para la prueba.",
      },
      [
        { signer: "PATIENT", name: "Paciente de prueba", image },
        { signer: "DOCTOR", name: "Médico de prueba", image },
      ],
    );
    expect(result.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(result.toString("latin1")).toContain("/Subtype /Image");
  });
});
