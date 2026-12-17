import { withAuth } from "@/lib/auth";

export const GET = withAuth(async (_req, user) => Response.json(
  { user: { id: user.id, email: user.email, name: user.name, legacyOwner: user.legacyOwner } },
  { headers: { "Cache-Control": "no-store" } }));
