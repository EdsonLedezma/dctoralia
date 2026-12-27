import { env } from "~/env";
import { db } from "~/server/db";
import { stripeClient } from "~/server/integrations/stripe/stripe-client";
import { processConnectWebhook } from "~/server/integrations/stripe/connect-webhook";
import { requestDepositRefund } from "~/server/integrations/stripe/connect-refunds";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_CONNECT_WEBHOOK_SECRET)
    return new Response(null, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });
  const body = await request.text();
  if (body.length > 1_000_000) return new Response(null, { status: 413 });
  const stripe = stripeClient();
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      env.STRIPE_CONNECT_WEBHOOK_SECRET,
    );
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const refund = await processConnectWebhook(db, event, stripe);
    if (refund)
      await requestDepositRefund(db, refund, stripe).catch(() => undefined);
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
