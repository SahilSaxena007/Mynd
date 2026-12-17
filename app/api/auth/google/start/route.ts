import { cookies } from "next/headers";
import { authorizationUrl, googleConfigured, newState, STATE_COOKIE } from "@/lib/google-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!googleConfigured()) return Response.json({ error: "Google sign-in is not configured yet." }, { status: 503 });
  const state = newState();
  (await cookies()).set(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax",
    path: "/api/auth/google", maxAge: 600 });
  return Response.redirect(authorizationUrl(req, state), 302);
}
