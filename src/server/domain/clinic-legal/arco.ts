import type { ArcoRight, ArcoStatus } from "@prisma/client";
import { env } from "~/env";
import { addBusinessDays, localDate } from "./business-days";

export const retentionNotice = "El expediente clínico debe conservarse al menos cinco años a partir del último acto médico, conforme a la NOM-004-SSA3-2012. Los datos sujetos a este deber permanecen bajo resguardo durante el plazo aplicable.";

const transitions: Record<ArcoStatus, readonly ArcoStatus[]> = {
  RECEIVED: ["IN_REVIEW", "APPROVED", "DENIED"],
  IN_REVIEW: ["APPROVED", "DENIED"],
  APPROVED: ["FULFILLED"],
  DENIED: [],
  FULFILLED: [],
};

export function extraNonbusinessDates() {
  return env.ARCO_EXTRA_NONBUSINESS_DATES?.split(",").map((value) => value.trim()) ?? [];
}

export function arcoResponseDue(receivedAt: Date, timeZone: string, extras = extraNonbusinessDates()) {
  return addBusinessDays(localDate(receivedAt, timeZone), 20, extras);
}

export function arcoTransition(input: {
  current: ArcoStatus;
  next: ArcoStatus;
  right: ArcoRight;
  response?: string;
  now: Date;
  timeZone: string;
  extras?: readonly string[];
}) {
  const { current, next, right, response, now, timeZone, extras } = input;
  if (!transitions[current].includes(next)) throw new Error("La solicitud ya cambió de estado.");
  if (next === "FULFILLED") return { status: next, fulfilledAt: now };
  if (next === "IN_REVIEW") return { status: next };
  if (!response?.trim()) throw new Error("Registra la respuesta comunicada al titular.");
  return {
    status: next,
    respondedAt: now,
    response: right === "CANCELLATION" ? `${response.trim()}\n\n${retentionNotice}` : response.trim(),
    fulfillDueAt: next === "APPROVED" ?
      addBusinessDays(localDate(now, timeZone), 15, extras ?? extraNonbusinessDates()) : null,
  };
}

