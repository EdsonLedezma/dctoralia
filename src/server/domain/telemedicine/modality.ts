import { env } from "~/env";
import type { Prisma, ServiceModality } from "@prisma/client";

export function videoEnabled(apiKey = env.DAILY_API_KEY) {
  return Boolean(apiKey?.trim());
}

export function offeredModalities(
  apiKey = env.DAILY_API_KEY,
): Prisma.ServiceWhereInput {
  return videoEnabled(apiKey) ? {} : { modality: "PRESENCIAL" };
}

export function modalityAvailable(modality: ServiceModality | undefined) {
  return modality !== "VIDEO" || videoEnabled();
}
