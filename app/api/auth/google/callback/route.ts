import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createSession, findOrCreateGoogleUser, findUserByGoogleSub } from "@/lib/db/users";
import { exchangeCode, googleConfigured, publicOrigin, signupsOpen, STATE_COOKIE } from "@/lib/google-auth";

export const dynamic = "force-dynamic";

// The session token goes back in the URL fragment: browsers never send a fragment to a server, so
// it reaches no log, and the /signed-in screen moves it into storage and wipes it from the address.
function finish(req: Request, fragment: Record<string, string>) {
  return new Response(null, { status: 303, headers: {
    Location: `${publicOrigin(req)}/signed-in#${new URLSearchParams(fragment).toString()}`, "Cache-Control": "no-store" } });
}

function sameState(a: string | undefined, b: string | null): boolean {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(req: Request) {
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value;
  jar.set(STATE_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/api/auth/google", maxAge: 0 });
  if (!googleConfigured()) return finish(req, { error: "not_configured" });
  const params = new URL(req.url).searchParams;
  if (params.get("error")) return finish(req, { error: "cancelled" });
  const code = params.get("code");
  if (!code || !sameState(expected, params.get("state"))) return finish(req, { error: "expired" });
  try {
    const identity = await exchangeCode(req, code);
    if (!signupsOpen() && !(await findUserByGoogleSub(identity.sub))
      && identity.email.toLowerCase() !== process.env.OWNER_EMAIL?.trim().toLowerCase()) {
      return finish(req, { error: "closed" });
    }
    const user = await findOrCreateGoogleUser(identity);
    return finish(req, { token: await createSession(user.id) });
  } catch (error) {
    console.error("Google sign-in failed:", error instanceof Error ? error.message : "unknown error");
    return finish(req, { error: "failed" });
  }
}
