import { timingSafeEqual } from "node:crypto";
import { withOwner } from "./db/owner";
import { findSessionUser, getLegacyOwner, type User } from "./db/users";

// The credential a request presents: `Authorization: Bearer <token>` (screens, B1), or the older
// `SECRET_TOKEN` header (the Android build and pre-B1 clients). If Authorization is present it alone
// decides; a bad one is never rescued by the other header.
export function presentedToken(req: Request): string | null {
  const authorization = req.headers.get("authorization");
  if (authorization !== null) {
    const match = /^Bearer ([A-Za-z0-9._~+/=-]{16,512})$/.exec(authorization.trim());
    return match ? match[1] : null;
  }
  const legacy = req.headers.get("SECRET_TOKEN")?.trim();
  return legacy || null;
}

const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;

function isLegacyToken(token: string): boolean {
  const expected = process.env.SECRET_TOKEN;
  if (!expected || expected === "change-me-to-a-long-random-string") return false;
  const actual = Buffer.from(token);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

// The single pre-B1 token still opens the vault it always opened (the legacy owner's); any other
// token must be a live session.
export async function authenticate(req: Request): Promise<User | null> {
  const token = presentedToken(req);
  if (!token) return null;
  if (isLegacyToken(token)) return getLegacyOwner();
  // Sessions are always 32 random bytes in base64url (lib/db/users.ts); anything else is refused
  // without a database lookup.
  if (!SESSION_TOKEN.test(token)) return null;
  return findSessionUser(token);
}

// Every vault route runs inside its caller's owner scope; lib/db/ refuses queries outside one.
export function withAuth(handler: (req: Request, user: User) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      const user = await authenticate(req);
      if (!user) return new Response("Unauthorized", { status: 401 });
      return await withOwner(user.id, () => handler(req, user));
    } catch (error) {
      if (error instanceof Response) return error;
      console.error("Vault request failed:", error instanceof Error ? error.message : "unknown error");
      return new Response(null, { status: 500 });
    }
  };
}
