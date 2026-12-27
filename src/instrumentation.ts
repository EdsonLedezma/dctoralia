import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  const { initializeErrorReporting } = await import(
    "./server/observability/server"
  );
  initializeErrorReporting();
}

export const onRequestError: Instrumentation.onRequestError = async (error) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  const { captureException } = await import("./server/observability/server");
  await captureException(error, "next.server");
};
