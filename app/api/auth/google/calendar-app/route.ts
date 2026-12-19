import { APP_CALENDAR_COOKIE } from "@/lib/app-sign-in";
import { CALENDAR_STATE_COOKIE } from "@/lib/calendar/google";

export const dynamic = "force-dynamic";

const GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth?";
const cookie = { httpOnly: true, secure: true, sameSite: "Lax", path: "/api/auth/google", maxAge: 600 };

function setCookie(name: string, value: string): string {
  return `${name}=${value}; Path=${cookie.path}; Max-Age=${cookie.maxAge}; HttpOnly; Secure; SameSite=${cookie.sameSite}`;
}

// B2: the calendar consent (B7) started from the Android app opens here, in a browser tab. The tab does
// not share the app's cookies, so this hop sets the consent's browser binding in the tab itself, marks
// it as the app's, and goes on to Google. It only ever forwards to Google's authorize endpoint, with
// the same state; the one-use request on the server still has to match at the callback.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const state = params.get("state") ?? "";
  const to = params.get("to") ?? "";
  const valid = /^[A-Za-z0-9_-]{32}$/.test(state) && to.startsWith(GOOGLE_AUTHORIZE)
    && new URL(to).searchParams.get("state") === state;
  if (!valid) return new Response("That link is not valid. Start again from Calendar in the app.", { status: 400,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const headers = new Headers({ Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  headers.append("Set-Cookie", setCookie(CALENDAR_STATE_COOKIE, state));
  headers.append("Set-Cookie", setCookie(APP_CALENDAR_COOKIE, "1"));
  return new Response(null, { status: 302, headers });
}
