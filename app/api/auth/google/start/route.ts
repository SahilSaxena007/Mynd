import { cookies } from "next/headers";
import { APP_CHALLENGE_COOKIE, validChallenge } from "@/lib/app-sign-in";
import { authorizationUrl, googleConfigured, newState, STATE_COOKIE } from "@/lib/google-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!googleConfigured()) return Response.json({ error: "Google sign-in is not configured yet." }, { status: 503 });
  const state = newState();
  const jar = await cookies();
  jar.set(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax",
    path: "/api/auth/google", maxAge: 600 });
  // The Android app (B2) signs in through this same flow; its challenge rides along in a cookie.
  const challenge = new URL(req.url).searchParams.get("app_challenge");
  jar.set(APP_CHALLENGE_COOKIE, validChallenge(challenge) ? challenge : "", { httpOnly: true, secure: true,
    sameSite: "lax", path: "/api/auth/google", maxAge: validChallenge(challenge) ? 600 : 0 });
  return Response.redirect(authorizationUrl(req, state), 302);
}
