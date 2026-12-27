import type { PrismaClient } from "@prisma/client";
import { env } from "~/env";
import {
  createSepRegistry, SEP_SOURCE, type SepRecord, type SepRegistry,
} from "~/server/integrations/sep/registry";
import { claimLegalQuota } from "~/server/domain/clinic-legal/rate-limit";
import { matchesSepName, matchesSepProfession } from "./sep-match";

export const resetLicenseReview = {
  licenseVerificationStatus: "PENDING",
  licenseReviewedAt: null,
  licenseReviewedById: null,
  licenseReviewNote: null,
} as const;

export type SepLookupResult =
  "MATCH" | "PARTIAL" | "NOT_FOUND" | "UNAVAILABLE" | "RATE_LIMIT" | "INVALID_LICENSE";

export const SEP_VERIFIED_NOTE = `Verificada con SEP · Fuente: ${SEP_SOURCE}`;
const MINUTE = 60_000;
const CACHE_TTL = 60 * MINUTE;
/** Global budget shared by every instance so the registry never sees bursts from Docallia. */
const QUOTA_PER_MINUTE = 30;
const cache = new Map<string, { expires: number; lookup: Promise<SepRecord | null> }>();

export function sepLookupEnabled() {
  return env.SEP_CEDULA_LOOKUP_ENABLED === "true";
}

export function classifySepLookup(
  doctor: { name: string; specialty: string },
  record: SepRecord | null,
): SepLookupResult {
  if (!record) return "NOT_FOUND";
  return matchesSepName(doctor.name, record) && matchesSepProfession(doctor.specialty, record.profession)
    ? "MATCH" : "PARTIAL";
}

function defaultRegistry() {
  return env.SEP_CEDULA_LOOKUP_URL
    ? createSepRegistry(env.SEP_CEDULA_LOOKUP_URL, env.SEP_CEDULA_LOOKUP_TOKEN)
    : null;
}

/**
 * Looks up a pending licence and stores minimal evidence. Never throws for registry
 * failures: registration and profile updates must not depend on the SEP.
 */
export async function checkDoctorWithSep(
  db: PrismaClient,
  doctorId: string,
  options: { force?: boolean; registry?: SepRegistry | null; now?: () => Date } = {},
): Promise<SepLookupResult | null> {
  if (!options.registry && !sepLookupEnabled()) return null;
  const now = options.now ?? (() => new Date());
  const doctor = await db.doctor.findUnique({
    where: { id: doctorId, licenseVerificationStatus: "PENDING" },
    select: {
      license: true, specialty: true, updatedAt: true,
      user: { select: { name: true } },
      sepLookup: { select: { checkedAt: true, license: true, result: true } },
    },
  });
  if (!doctor) return null;
  const previous = doctor.sepLookup;
  if (previous?.license === doctor.license && now().getTime() - previous.checkedAt.getTime() < MINUTE) {
    return previous.result as SepLookupResult;
  }

  const license = doctor.license.trim().toUpperCase();
  let result: SepLookupResult = "UNAVAILABLE";
  let profession: string | null = null;
  try {
    const registry = options.registry === undefined ? defaultRegistry() : options.registry;
    if (!/^[A-Z0-9]{4,32}$/.test(license)) {
      result = "INVALID_LICENSE";
    } else if (registry) {
      let entry = options.registry ? undefined : cache.get(license);
      if (!entry || entry.expires <= now().getTime() || options.force) {
        if (!(await claimLegalQuota(db, "sep", QUOTA_PER_MINUTE, MINUTE, now().getTime()))) {
          result = "RATE_LIMIT";
          entry = undefined;
        } else {
          if (cache.size >= 500) cache.clear();
          const lookup = registry.lookup(license);
          entry = { expires: now().getTime() + CACHE_TTL, lookup };
          if (!options.registry) {
            cache.set(license, entry);
            lookup.catch(() => { if (cache.get(license)?.lookup === lookup) cache.delete(license); });
          }
        }
      }
      if (entry) {
        const record = await entry.lookup;
        profession = record?.profession ?? null;
        result = classifySepLookup({ name: doctor.user.name, specialty: doctor.specialty }, record);
      }
    }
  } catch {
    result = "UNAVAILABLE";
  }

  const checkedAt = now();
  await db.$transaction(async (tx) => {
    // Only apply the result if the credentials did not change while the registry answered.
    const updated = await tx.doctor.updateMany({
      where: {
        id: doctorId, license: doctor.license, updatedAt: doctor.updatedAt,
        user: { name: doctor.user.name }, licenseVerificationStatus: "PENDING",
      },
      data: {
        updatedAt: checkedAt,
        ...(result === "MATCH" ? {
          licenseVerificationStatus: "VERIFIED",
          licenseReviewedAt: checkedAt,
          licenseReviewNote: SEP_VERIFIED_NOTE,
        } : {}),
      },
    });
    if (updated.count !== 1) return;
    const evidence = { license: doctor.license, result, profession, source: SEP_SOURCE, checkedAt };
    await tx.doctorSepLookup.upsert({
      where: { doctorId },
      create: { doctorId, ...evidence },
      update: evidence,
    });
  });
  return result;
}
