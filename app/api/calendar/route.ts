import { withAuth } from "@/lib/auth";
import { getCalendarConnection, getOwnerGoogleAccount } from "@/lib/db/calendar";
import { googleConfigured } from "@/lib/google-auth";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export const GET = withAuth(async () => {
  const connection = await getCalendarConnection();
  const account = await getOwnerGoogleAccount();
  return Response.json({ configured: googleConfigured(), signedInWithGoogle: !!account.googleSub,
    connected: !!connection, email: connection?.googleEmail ?? null }, { headers });
});
