import { randomBytes } from "node:crypto";

// B1: Sign in with Google, server side (authorization-code flow, confidential client). Basic
// identity scopes only; calendar access is asked for later and separately (B7).
export const STATE_COOKIE = "mynd_oauth_state";
const SCOPES = "openid email profile";

export function googleConfigured(): boolean {
  return !!process.env.GOOGLE_CLIENT_ID?.trim() && !!process.env.GOOGLE_CLIENT_SECRET?.trim();
}

// The public origin. Railway passes the public host in the request; APP_URL overrides it.
export function publicOrigin(req: Request): string {
  const configured = process.env.APP_URL?.trim().replace(/\/$/, "");
  if (configured) return configured;
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const host = forwardedHost || req.headers.get("host") || new URL(req.url).host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim()
    || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export function redirectUri(req: Request): string {
  return `${publicOrigin(req)}/api/auth/google/callback`;
}

export function newState(): string {
  return randomBytes(24).toString("base64url");
}

export function authorizationUrl(req: Request, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!.trim(), redirect_uri: redirectUri(req),
    response_type: "code", scope: SCOPES, state, prompt: "select_account" }).toString();
  return url.toString();
}

export type GoogleIdentity = { sub: string; email: string; name: string | null };

// The ID token comes straight from Google's token endpoint over TLS, so its claims are checked
// (issuer, audience, expiry, verified email) rather than its signature, as Google's docs allow.
export function identityFromIdToken(idToken: string, clientId: string, nowSeconds = Date.now() / 1000): GoogleIdentity {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed ID token.");
  const claims: Record<string, unknown> = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("Wrong issuer.");
  if (claims.aud !== clientId) throw new Error("Wrong audience.");
  if (typeof claims.exp !== "number" || claims.exp < nowSeconds) throw new Error("Expired ID token.");
  if (claims.email_verified !== true) throw new Error("Email not verified.");
  if (typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string" || !claims.email) {
    throw new Error("ID token missing identity.");
  }
  return { sub: claims.sub, email: claims.email, name: typeof claims.name === "string" ? claims.name : null };
}

export async function exchangeCode(req: Request, code: string): Promise<GoogleIdentity> {
  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: redirectUri(req), grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google token exchange failed (HTTP ${response.status}).`);
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("id_token" in body) || typeof body.id_token !== "string") {
    throw new Error("Google returned no ID token.");
  }
  return identityFromIdToken(body.id_token, clientId);
}

// Who may create a new account. Existing accounts can always sign in. Staging is open so it can be
// tested; anywhere else new accounts need SIGNUPS_OPEN=true, so production stays closed by default.
export function signupsOpen(): boolean {
  return process.env.APP_ENV?.trim().toLowerCase() === "staging" || process.env.SIGNUPS_OPEN?.trim() === "true";
}
