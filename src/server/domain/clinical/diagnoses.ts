import { z } from "zod";

import { findCie10Code } from "~/lib/cie10/search";

export const encounterDiagnosesInput = z
  .array(z.object({ code: z.string().trim().max(8), isPrimary: z.boolean() }))
  .max(20)
  .transform((value, ctx) => {
    const entries = value.flatMap(({ code, isPrimary }, index) => {
      const entry = findCie10Code(code);
      if (entry) return [{ ...entry, isPrimary }];
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [index, "code"],
        message: "Selecciona un código del catálogo CIE-10.",
      });
      return [];
    });
    if (new Set(entries.map(({ code }) => code)).size !== entries.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Evita repetir diagnósticos.",
      });
    if (
      entries.length &&
      entries.filter(({ isPrimary }) => isPrimary).length !== 1
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecciona un diagnóstico principal.",
      });
    return entries;
  });
