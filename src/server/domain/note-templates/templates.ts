import { z } from "zod";

export const soapFields = {
  subjective: "Subjetivo",
  objective: "Objetivo",
  assessment: "Valoración clínica",
  plan: "Plan",
} as const;

export type SoapField = keyof typeof soapFields;
export type SoapValues = Record<SoapField, string>;

const noteText = z.string().trim().max(12_000);

export const noteTemplateInput = z
  .object({
    id: z.string().cuid().optional(),
    name: z.string().trim().min(2).max(120),
    specialty: z.string().trim().min(2).max(120),
    subjective: noteText,
    objective: noteText,
    assessment: noteText,
    plan: noteText,
  })
  .refine(
    (value) =>
      value.subjective || value.objective || value.assessment || value.plan,
    {
      message: "Escribe contenido en al menos un apartado SOAP.",
    },
  );

export const quickPhraseInput = z.object({
  id: z.string().cuid().optional(),
  label: z.string().trim().min(2).max(100),
  text: noteText.min(1).max(2000),
});

export function appendQuickPhrase(note: string, phrase: string) {
  return [note.trimEnd(), phrase.trim()].filter(Boolean).join("\n");
}

export function applySoapTemplate(
  current: SoapValues,
  template: SoapValues,
): SoapValues {
  return {
    subjective: current.subjective.trim()
      ? current.subjective
      : template.subjective,
    objective: current.objective.trim()
      ? current.objective
      : template.objective,
    assessment: current.assessment.trim()
      ? current.assessment
      : template.assessment,
    plan: current.plan.trim() ? current.plan : template.plan,
  };
}
