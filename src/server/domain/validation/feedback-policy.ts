import { z } from "zod";

export const validationFeedbackInput = z
  .object({
    body: z
      .string()
      .trim()
      .min(3, "Escribe al menos tres caracteres.")
      .max(2000, "Tu nota puede tener hasta 2000 caracteres."),
  })
  .strict();

// useInfiniteQuery always sends `direction` alongside the cursor.
export const validationFeedbackListInput = z
  .object({
    cursor: z.string().cuid().nullish(),
    direction: z.enum(["forward", "backward"]).optional(),
  })
  .strict()
  .optional();

export function validationWindow(
  enabled: string,
  until: string | undefined,
  now = new Date(),
) {
  if (until === undefined)
    return { enabled: enabled === "true", closesAt: null };
  const closesAt = new Date(until);
  return {
    enabled:
      enabled === "true" &&
      Number.isFinite(closesAt.valueOf()) &&
      closesAt > now,
    closesAt: Number.isFinite(closesAt.valueOf()) ? closesAt : null,
  };
}
