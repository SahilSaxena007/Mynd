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

export const APP_PACKAGE = "app.mynd.android";

// The result rides in the query (an Android intent URL uses the fragment for itself).
export function appRedirect(result: Record<string, string>): string {
  return `${APP_REDIRECT}?${new URLSearchParams(result).toString()}`;
}

// The same link as an Android intent URL, which Chrome opens in the named app.
export function appIntentUrl(result: Record<string, string>, target: AppTarget = "signed-in"): string {
  return `intent://${target}?${new URLSearchParams(result).toString()}#Intent;scheme=mynd;package=${APP_PACKAGE};end`;
}

// Where in the app a browser tab hands back to: sign-in, or the calendar consent (B7) started in the app.
export type AppTarget = "signed-in" | "calendar";
// Set when the calendar consent was started from the Android app, so its end returns to the app.
export const APP_CALENDAR_COOKIE = "mynd_app_calendar";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Chrome on Android refuses a redirect to an app when no tap started that navigation, and Google's
// last hop to our callback is script-driven, so a 303 to mynd:// can strand the sign-in tab. Instead
// the callback serves this page: it tries to open the app at once and shows an "Open Mynd" button,
// whose tap Chrome always honours. The code in it is useless without the phone's verifier.
export function appReturnPage(result: Record<string, string>, target: AppTarget = "signed-in"): string {
  const intent = escapeHtml(appIntentUrl(result, target));
  const heading = target === "calendar" ? "Calendar" : "code" in result ? "Signed in" : "Sign-in didn't finish";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Back to Mynd</title>
<style>body{margin:0;background:#F6F5F2;color:#17161C;font:17px/1.5 system-ui,sans-serif;display:flex;
min-height:100vh;align-items:center;justify-content:center}main{padding:24px;max-width:360px;text-align:center}
a.button{display:block;margin-top:20px;padding:14px 20px;border-radius:12px;background:#5B3FC4;color:#fff;
font-weight:600;text-decoration:none}p{color:#45434D}</style></head>
<body><main><h1 style="font-size:24px">${heading}</h1><p>Returning to the Mynd app…</p>
<a class="button" id="open" href="${intent}">Open Mynd</a></main>
<script>location.replace(document.getElementById("open").href)</script></body></html>`;
}
