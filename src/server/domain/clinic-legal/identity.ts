import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import SentDm from "@sentdm/sentdm";
import { env } from "~/env";
import { SentMessagingProvider } from "~/server/integrations/sent/sent-messaging-provider";

export const OTP_LIFETIME_MS = 10 * 60_000;
export const OTP_ATTEMPTS = 5;

export function requestIp(headers: Headers) {
  const forwarded = headers.get("x-vercel-forwarded-for") ?? headers.get("x-forwarded-for");
  const candidate = forwarded?.split(",").at(-1)?.trim();
  return candidate && isIP(candidate) ? candidate : null;
}

export function newArcoCode() {
  return String(randomInt(1_000_000)).padStart(6, "0");
}

export function arcoDigest(secret: string, ...values: string[]) {
  return createHmac("sha256", secret).update(JSON.stringify(values)).digest("hex");
}

export function validArcoCode(secret: string, id: string, code: string, hash: string) {
  return timingSafeEqual(Buffer.from(arcoDigest(secret, id, code), "hex"), Buffer.from(hash, "hex"));
}

export function arcoChannels() {
  const available = Boolean(env.ARCO_OTP_SECRET) && env.DEMO_MODE !== "true";
  return {
    email: available && Boolean(env.ARCO_RESEND_API_KEY && env.ARCO_EMAIL_FROM),
    phone: available && env.SENT_ENABLED === "true" && env.SENT_SANDBOX === "false" &&
      Boolean(env.SENT_API_KEY && env.ARCO_SMS_TEMPLATE),
  };
}

export async function deliverArcoCode(contact: string, id: string, code: string) {
  if (contact.startsWith("+")) {
    const provider = new SentMessagingProvider(
      new SentDm({ apiKey: env.SENT_API_KEY, timeout: 5_000, maxRetries: 0 }),
      { profileId: env.SENT_PROFILE_ID, sandbox: false },
    );
    await provider.send({
      channel: "SMS", recipient: contact, template: env.ARCO_SMS_TEMPLATE!,
      payload: { code }, idempotencyKey: `arco-code:${id}`, sandbox: false,
    });
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.ARCO_RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `arco-code:${id}`,
    },
    body: JSON.stringify({
      from: env.ARCO_EMAIL_FROM,
      to: [contact],
      subject: "Código de verificación para tu solicitud de privacidad",
      text: `Tu código de verificación es ${code}. Caduca en 10 minutos.`,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error("No fue posible enviar el código.");
}

