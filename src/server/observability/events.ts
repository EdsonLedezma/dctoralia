import type { ErrorEvent, Event } from "@sentry/nextjs";

const errorSources = [
  "next.server",
  "next.render",
  "browser.error",
  "browser.rejection",
  "trpc.procedure",
  "trpc.context",
  "clinical.upload",
  "avatar.upload",
  "cron.messages",
  "cron.notifications",
] as const;

export type ErrorSource = (typeof errorSources)[number];

const errorKinds = [
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "PrismaClientKnownRequestError",
  "PrismaClientInitializationError",
] as const;

export function errorKind(error: unknown) {
  const name = error instanceof Error ? error.name : undefined;
  return errorKinds.find((kind) => kind === name) ?? "Error";
}

export function scrubErrorEvent(event: Event): ErrorEvent | null {
  const source = errorSources.find((value) => value === event.tags?.source);
  if (!source) return null;
  const kind =
    errorKinds.find((value) => value === event.tags?.kind) ?? "Error";

  // Reconstruct the payload from fixed values. SDK context and exception text
  // can contain request data, user identifiers, or clinical content.
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: "javascript",
    level: "error",
    environment: process.env.NODE_ENV,
    exception: { values: [{ type: kind, value: source }] },
    tags: { source, kind },
    fingerprint: [source, kind],
  };
}

export const errorReportingOptions = {
  sendDefaultPii: false,
  defaultIntegrations: false as const,
  sendClientReports: false,
  beforeSend: scrubErrorEvent,
};
