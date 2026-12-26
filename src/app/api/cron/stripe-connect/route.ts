import { timingSafeEqual } from "node:crypto";
import { env } from "~/env";
import { db } from "~/server/db";
import { requestDepositRefund } from "~/server/integrations/stripe/connect-refunds";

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
  if (!env.STRIPE_SECRET_KEY) return Response.json({ status: "disabled" });

  try {
    const pending = await db.appointment.findMany({
      where: { refundPending: true, clinicId: { not: null } },
      select: { id: true, clinicId: true },
      orderBy: { updatedAt: "asc" },
      take: 8,
    });
    const results = await Promise.allSettled(
      pending.map(async ({ id, clinicId }) => {
        if (!clinicId) return;
        try {
          await requestDepositRefund(db, { id, clinicId });
        } finally {
          // Rotate stuck requests so they cannot starve newer refunds.
          await db.appointment.updateMany({
            where: { id, clinicId, refundPending: true },
            data: { updatedAt: new Date() },
          });
        }
      }),
    );
    const failures = results.filter(
      (result) => result.status === "rejected",
    ).length;
    return Response.json(
      { checked: pending.length, failures },
      { status: failures ? 503 : 200 },
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}
