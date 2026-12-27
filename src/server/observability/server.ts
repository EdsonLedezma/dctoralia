import * as Sentry from "@sentry/nextjs";
import { env } from "~/env";
import { errorKind, errorReportingOptions, type ErrorSource } from "./events";

export function initializeErrorReporting() {
  if (!env.SENTRY_DSN) return;
  Sentry.init({
    ...errorReportingOptions,
    dsn: env.SENTRY_DSN,
    enableOpenTelemetrySetup: false,
  });
}

export async function captureException(error: unknown, source: ErrorSource) {
  if (!env.SENTRY_DSN) return;
  Sentry.captureEvent({ tags: { source, kind: errorKind(error) } });
  await Sentry.flush(750);
}
