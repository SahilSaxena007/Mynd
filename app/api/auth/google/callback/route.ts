import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { APP_CALENDAR_COOKIE, appReturnPage, APP_CHALLENGE_COOKIE, sealAppCode, validChallenge } from "@/lib/app-sign-in";
import { createSession, findOrCreateGoogleUser, findUserByGoogleSub, hashToken } from "@/lib/db/users";
import { claimCalendarRequest, getOwnerGoogleAccount, saveCalendarConnection } from "@/lib/db/calendar";
import { withOwner } from "@/lib/db/owner";
import { sealToken } from "@/lib/calendar/crypto";
import { CALENDAR_STATE_COOKIE, exchangeCalendarCode } from "@/lib/calendar/google";
import { exchangeCode, googleConfigured, publicOrigin, signupsOpen, STATE_COOKIE } from "@/lib/google-auth";

export const dynamic = "force-dynamic";

// The session token goes back in the URL fragment: browsers never send a fragment to a server, so
// it reaches no log, and the /signed-in screen moves it into storage and wipes it from the address.
function finish(req: Request, fragment: Record<string, string>, appChallenge?: string) {
  // From the Android app: back to the app, with a code only that app can exchange (lib/app-sign-in.ts).
  if (appChallenge) {
    const { token, ...rest } = fragment;
    const page = appReturnPage(token ? { code: sealAppCode(token, appChallenge) } : rest);
    return new Response(page, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
  return new Response(null, { status: 303, headers: {
    Location: `${publicOrigin(req)}/signed-in#${new URLSearchParams(fragment).toString()}`, "Cache-Control": "no-store" } });
}

function sameState(a: string | undefined, b: string | null): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function backTo(req: Request, outcome: string, app: boolean) {
  // Started from the Android app (B2): hand back to the app, which shows /calendar in its own view.
  if (app) return new Response(appReturnPage({ result: outcome }, "calendar"), { status: 200, headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  return new Response(null, { status: 303, headers: {
    Location: `${publicOrigin(req)}/calendar?${new URLSearchParams({ result: outcome }).toString()}`, "Cache-Control": "no-store" } });
}

// B7: the calendar consent comes back to the same registered callback. It is recognised by its own
// cookie, and must match a one-use request on the server; the Google account that granted access must
// be the account that is signed in, so one person's calendar can never land in another's vault.
async function finishCalendar(req: Request, expected: string, params: URLSearchParams, app: boolean): Promise<Response> {
  const backToCalendar = (request: Request, outcome: string) => backTo(request, outcome, app);
  if (!googleConfigured()) return backToCalendar(req, "not_configured");
  if (params.get("error")) return backToCalendar(req, "cancelled");
  const state = params.get("state");
  const code = params.get("code");
  if (!code || !sameState(expected, state)) return backToCalendar(req, "expired");
  const owner = await claimCalendarRequest(hashToken(state!));
  if (!owner) return backToCalendar(req, "expired");
  return withOwner(owner, async () => {
    try {
      const account = await getOwnerGoogleAccount();
      const grant = await exchangeCalendarCode(req, code);
      if (!account.googleSub || grant.identity.sub !== account.googleSub) return backToCalendar(req, "wrong_account");
      await saveCalendarConnection(grant.identity.email, sealToken(grant.refreshToken), grant.scope);
      return backToCalendar(req, "connected");
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      console.error("Calendar connect failed:", message);
      return backToCalendar(req, message === "missing_scope" ? "no_permission" : "failed");
    }
  });
}

export async function GET(req: Request) {
  const jar = await cookies();
  const calendarState = jar.get(CALENDAR_STATE_COOKIE)?.value;
  // Only a callback whose state matches the calendar cookie is a calendar one; a sign-in started after
  // an abandoned calendar consent still signs in.
  if (calendarState && sameState(calendarState, new URL(req.url).searchParams.get("state"))) {
    jar.set(CALENDAR_STATE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth/google", maxAge: 0 });
    const app = jar.get(APP_CALENDAR_COOKIE)?.value === "1";
    if (app) jar.set(APP_CALENDAR_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth/google", maxAge: 0 });
    return finishCalendar(req, calendarState, new URL(req.url).searchParams, app);
  }
  const expected = jar.get(STATE_COOKIE)?.value;
  jar.set(STATE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth/google", maxAge: 0 });
  const appCookie = jar.get(APP_CHALLENGE_COOKIE)?.value;
  const app = validChallenge(appCookie) ? appCookie : undefined;
  if (appCookie !== undefined) {
    jar.set(APP_CHALLENGE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth/google", maxAge: 0 });
  }
  const done = (fragment: Record<string, string>) => finish(req, fragment, app);
  if (!googleConfigured()) return done({ error: "not_configured" });
  const params = new URL(req.url).searchParams;
  if (params.get("error")) return done({ error: "cancelled" });
  const code = params.get("code");
  if (!code || !sameState(expected, params.get("state"))) return done({ error: "expired" });
  try {
    const identity = await exchangeCode(req, code);
    if (!signupsOpen() && !(await findUserByGoogleSub(identity.sub))
      && identity.email.toLowerCase() !== process.env.OWNER_EMAIL?.trim().toLowerCase()) {
      return done({ error: "closed" });
    }
    const user = await findOrCreateGoogleUser(identity);
    return done({ token: await createSession(user.id) });
  } catch (error) {
    console.error("Google sign-in failed:", error instanceof Error ? error.message : "unknown error");
    return done({ error: "failed" });
  }
}
