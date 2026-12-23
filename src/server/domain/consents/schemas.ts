import { z } from "zod";

export const createConsentInput = z.object({
  patientId: z.string().cuid(),
  encounterId: z.string().cuid().optional(),
  templateId: z.string().cuid(),
  procedure: z.string().trim().min(2).max(240),
  location: z.string().trim().min(2).max(240),
});

const signature = z
  .string()
  .max(262_144)
  .regex(
    /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/,
    "Agrega una firma en PNG.",
  );
const witness = z.object({
  name: z.string().trim().min(2).max(180),
  signature,
});
export const signConsentInput = z.object({
  consentId: z.string().cuid(),
  patientSignature: signature,
  doctorSignature: signature,
  witnesses: z.array(witness).max(2),
});
