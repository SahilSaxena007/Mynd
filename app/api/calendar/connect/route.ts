import { withAuth } from "@/lib/auth";
import { createCalendarRequest, getOwnerGoogleAccount } from "@/lib/db/calendar";
import { hashToken } from "@/lib/db/users";
import { calendarAuthorizationUrl, CALENDAR_STATE_COOKIE } from "@/lib/calendar/google";
import { googleConfigured, newState, publicOrigin } from "@/lib/google-auth";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

// B7: starts the separate calendar consent. The request is bound twice: to this account on the server
// (oauth_requests, one use, ten minutes) and to this browser by a cookie, so nobody can finish
// someone else's consent into their own account or theirs into someone else's.
export const POST = withAuth(async (req) => {
  if (!googleConfigured()) return Response.json({ error: "Google is not configured yet." }, { status: 503, headers });
  const account = await getOwnerGoogleAccount();
  if (!account.googleSub) return Response.json({ error: "Sign in with Google first." }, { status: 409, headers });
  const state = newState();
  await createCalendarRequest(hashToken(state));
  const google = calendarAuthorizationUrl(req, state, account.email);
  // B2: from the Android app the consent runs in a browser tab, which does not share the app's
  // cookies; a server hop in that tab sets the browser binding there (api/auth/google/calendar-app).
  const input = await req.json().catch(() => null) as { app?: unknown } | null;
  if (input?.app === true) {
    const hop = new URL(`${publicOrigin(req)}/api/auth/google/calendar-app`);
    hop.search = new URLSearchParams({ state, to: google }).toString();
    return Response.json({ url: hop.toString() }, { headers });
  }
  const cookie = `${CALENDAR_STATE_COOKIE}=${state}; Path=/api/auth/google; Max-Age=600; HttpOnly; Secure; SameSite=Lax`;
  return Response.json({ url: google },
    { headers: { ...headers, "Set-Cookie": cookie } });
});
