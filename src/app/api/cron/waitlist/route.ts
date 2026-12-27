import { timingSafeEqual } from "node:crypto";
import { env } from "~/env";
import { db } from "~/server/db";
import { processWaitlist } from "~/server/domain/waitlist/offers";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET ?? ""}`);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (
    !env.CRON_SECRET ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return new Response(null, { status: 401 });
  try {
    const result = await processWaitlist(db);
    return Response.json(result, { status: result.failed ? 503 : 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
