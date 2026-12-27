import { z } from "zod";

const templateKeys = ["paciente", "doctor", "procedimiento", "fecha"] as const;
type TemplateKey = (typeof templateKeys)[number];
type TemplateVariables = Record<TemplateKey, string>;

function unknownVariables(text: string) {
  return [...text.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)]
    .map((match) => match[1] ?? "")
    .filter((key) => !templateKeys.some((allowed) => allowed === key));
}

export const consentTemplateInput = z
  .object({
    id: z.string().cuid().optional(),
    title: z.string().trim().min(2).max(160),
    body: z.string().trim().min(10).max(16_000),
  })
  .superRefine(({ title, body }, ctx) => {
    for (const [field, text] of [
      ["title", title],
      ["body", body],
    ] as const) {
      const unsupported = unknownVariables(text);
      if (unsupported.length)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `Variable no admitida: ${unsupported.join(", ")}.`,
        });
    }
  });

export function renderConsentTemplate(text: string, values: TemplateVariables) {
  return text.replace(/\{\{\s*([^{}]*?)\s*\}\}/g, (token, key: string) => {
    const variable = templateKeys.find((allowed) => allowed === key);
    return variable ? values[variable] : token;
  });
}
