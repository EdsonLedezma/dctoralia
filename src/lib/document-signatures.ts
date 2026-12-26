export const signatureDocumentLabels = {
  RECETA: "Receta",
  NOTA: "Nota clínica",
  ORDEN: "Orden clínica",
} as const;

export type SignatureDocumentType = keyof typeof signatureDocumentLabels;

export const personalRfcPattern = /^[A-ZÑ&]{4}[0-9]{6}[A-Z0-9]{3}$/u;
export const signatureFileMaxBytes = 16_384;
