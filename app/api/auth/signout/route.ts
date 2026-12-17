import { presentedToken } from "@/lib/auth";
import { revokeSession } from "@/lib/db/users";

// Revokes the session presented. The legacy single token cannot be revoked here (it is a setting).
export async function POST(req: Request) {
  const token = presentedToken(req);
  if (token) await revokeSession(token);
  return new Response(null, { status: 204 });
}
