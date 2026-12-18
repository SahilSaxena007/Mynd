import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

// B2: Sign in with Google from the Android app, on top of B1's web flow.
// The app opens /api/auth/google/start?app_challenge=<C> in a browser tab, where C =
// base64url(sha256(verifier)) and the verifier never leaves the phone. After Google, the callback
// redirects to mynd://signed-in#code=<sealed>. The sealed code holds the new session token, bound to
// C and expiring in five minutes; POST /api/auth/app/exchange opens it only with the verifier. So
// another app that catches the mynd:// link gets a code it cannot use (the PKCE idea).

export const APP_REDIRECT = "mynd://signed-in";
export const APP_CHALLENGE_COOKIE = "mynd_app_challenge";
const TTL_MS = 5 * 60 * 1000;
const challengeShape = /^[A-Za-z0-9_-]{43}$/; // base64url of 32 bytes, no padding

export function validChallenge(value: string | null | undefined): value is string {
  return typeof value === "string" && challengeShape.test(value);
}

export function challengeFor(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function key(): Buffer {
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!secret) throw new Error("GOOGLE_CLIENT_SECRET is not set.");
  return createHash("sha256").update(`mynd-app-sign-in:${secret}`).digest();
}

export function sealAppCode(token: string, challenge: string, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ t: token, c: challenge, e: now + TTL_MS }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

// The session token, or null for anything wrong (tampered, expired, wrong verifier).
export function openAppCode(code: string, verifier: string, now = Date.now()): string | null {
  if (typeof code !== "string" || typeof verifier !== "string" || verifier.length < 43 || verifier.length > 128) return null;
  try {
    const raw = Buffer.from(code, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const { t, c, e } = JSON.parse(plain) as { t?: unknown; c?: unknown; e?: unknown };
    if (typeof t !== "string" || typeof c !== "string" || typeof e !== "number" || e < now) return null;
    const expected = Buffer.from(c);
    const actual = Buffer.from(challengeFor(verifier));
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    return t;
  } catch {
    return null;
  }
}

export function appRedirect(fragment: Record<string, string>): string {
  return `${APP_REDIRECT}#${new URLSearchParams(fragment).toString()}`;
}
