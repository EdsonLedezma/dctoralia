import * as Sentry from "@sentry/nextjs";
import { env } from "~/env";
import { errorKind, errorReportingOptions, type ErrorSource } from "./events";

export function captureBrowserException(error: unknown, source: ErrorSource) {
  if (!env.NEXT_PUBLIC_SENTRY_DSN) return;
  Sentry.captureEvent({ tags: { source, kind: errorKind(error) } });
}

export function initializeBrowserErrorReporting() {
  if (!env.NEXT_PUBLIC_SENTRY_DSN) return;
  Sentry.init({
    ...errorReportingOptions,
    dsn: env.NEXT_PUBLIC_SENTRY_DSN,
    transportOptions: { fetchOptions: { referrerPolicy: "no-referrer" } },
  });
  window.addEventListener("error", (event) => {
    captureBrowserException(event.error, "browser.error");
  });
  window.addEventListener("unhandledrejection", (event) => {
    captureBrowserException(event.reason, "browser.rejection");
  });
}
