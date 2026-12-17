import { authenticate } from "@/lib/auth";
import { isStaging } from "@/lib/app-env";
import { createSession, createTestUser } from "@/lib/db/users";

// Staging only: a throwaway account, so isolation between users can be checked over HTTP without a
// second Google account. Only the legacy owner may ask. Anywhere but staging it does not exist.
export async function POST(req: Request) {
  if (!isStaging()) return new Response("Not found", { status: 404 });
  const caller = await authenticate(req);
  if (!caller?.legacyOwner) return new Response("Unauthorized", { status: 401 });
  const user = await createTestUser(`test user ${new Date().toISOString()}`);
  return Response.json({ userId: user.id, token: await createSession(user.id) }, { status: 201,
    headers: { "Cache-Control": "no-store" } });
}
