import { withAuth } from "@/lib/auth";
import { listMeetings } from "@/lib/db/meetings";

export const GET = withAuth(async () =>
  Response.json({ meetings: await listMeetings() }, { headers: { "Cache-Control": "no-store" } }));
