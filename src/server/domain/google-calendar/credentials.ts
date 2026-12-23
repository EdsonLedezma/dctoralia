import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

const stateSchema = z.object({
  doctorId: z.string(),
  clinicId: z.string(),
  nonce: z.string(),
  expires: z.number(),
});

function signState(key: Buffer, payload: string) {
  const signingKey = hkdfSync(
    "sha256",
    key,
    "",
    "dopilot:google-calendar:oauth-state",
    32,
  );
  return createHmac("sha256", Buffer.from(signingKey))
    .update(payload)
    .digest("base64url");
}

export function newOAuthAttempt(
  key: Buffer,
  doctorId: string,
  clinicId: string,
  now = Date.now(),
) {
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      doctorId,
      clinicId,
      nonce,
      expires: now + 600_000,
    }),
  ).toString("base64url");
  return {
    cookie: `${nonce}.${verifier}`,
    challenge: createHash("sha256").update(verifier).digest("base64url"),
    state: `${payload}.${signState(key, payload)}`,
  };
}

export function verifyOAuthAttempt(
  key: Buffer,
  state: string,
  cookie: string,
  now = Date.now(),
) {
  const [payload, mac, extra] = state.split(".");
  if (!payload || !mac || extra !== undefined || state.length > 2048)
    return null;
  const a = Buffer.from(mac);
  const b = Buffer.from(signState(key, payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const attempt = stateSchema.parse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
    const [nonce, verifier, extra] = cookie.split(".");
    if (
      extra !== undefined ||
      nonce !== attempt.nonce ||
      !verifier ||
      !/^[\w-]{43}$/.test(verifier) ||
      attempt.expires <= now
    )
      return null;
    return { ...attempt, verifier };
  } catch {
    return null;
  }
}

export function encryptRefreshToken(
  key: Buffer,
  token: string,
  binding: string,
) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(binding));
  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [nonce, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");
}

export function decryptRefreshToken(
  key: Buffer,
  sealed: string,
  binding: string,
) {
  const [nonce, tag, encrypted, extra] = sealed.split(".");
  if (!nonce || !tag || !encrypted || extra !== undefined)
    throw new Error("Credencial de calendario no válida.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(nonce, "base64url"),
    { authTagLength: 16 },
  );
  decipher.setAAD(Buffer.from(binding));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
