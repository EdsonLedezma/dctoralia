import { timingSafeEqual } from "node:crypto";
import { env } from "~/env";
import { db } from "~/server/db";
import { googleCalendarConfig } from "~/server/domain/google-calendar/config";
import { runGoogleCalendarSync } from "~/server/domain/google-calendar/cron";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET ?? ""}`);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    !env.CRON_SECRET ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return new Response(null, { status: 401 });
  }
  const config = googleCalendarConfig();
  if (!config) return Response.json({ status: "disabled" });
  try {
    return Response.json(await runGoogleCalendarSync(db, config));
  } catch {
    return new Response(null, { status: 503 });
  }
}
