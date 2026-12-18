import { withAuth } from "@/lib/auth";
import { revokeCalendarConnection } from "@/lib/db/calendar";

export const dynamic = "force-dynamic";

// Mynd stops using the stored grant at once (it is never read again). Removing Mynd's access on the
// Google side is in the person's Google account settings; the screen links there.
export const POST = withAuth(async () => {
  await revokeCalendarConnection();
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
