import { z } from "zod";
import { personalRfcPattern } from "~/lib/document-signatures";

export const professionalProfileInput = z
  .object({
    degreeInstitution: z.string().trim().min(1).max(250),
    specialtyLicense: z.string().trim().max(80),
    specialtyInstitution: z.string().trim().max(250),
    signatureRfc: z
      .string()
      .trim()
      .toUpperCase()
      .refine(
        (value) => !value || personalRfcPattern.test(value),
        "Captura un RFC de persona física de 13 caracteres.",
      )
      .optional(),
  })
  .refine(
    (profile) =>
      !profile.specialtyLicense || Boolean(profile.specialtyInstitution),
    {
      message: "Captura la institución de especialidad.",
      path: ["specialtyInstitution"],
    },
  );

export const professionalProfileSelect = {
  degreeInstitution: true,
  specialtyLicense: true,
  specialtyInstitution: true,
  signaturePathname: true,
  logoPathname: true,
  signatureRfc: true,
} as const;

type Profile = Record<keyof typeof professionalProfileSelect, string | null>;

export function professionalProfileView(profile: Profile | null) {
  return {
    degreeInstitution: profile?.degreeInstitution ?? "",
    specialtyLicense: profile?.specialtyLicense ?? "",
    specialtyInstitution: profile?.specialtyInstitution ?? "",
    hasSignature: Boolean(profile?.signaturePathname),
    hasLogo: Boolean(profile?.logoPathname),
    signatureRfc: profile?.signatureRfc ?? "",
  };
}
