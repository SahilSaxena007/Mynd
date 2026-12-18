import { withAuth } from "@/lib/auth";
import { calendarFailure } from "@/lib/calendar/http";
import { upcomingCalls } from "@/lib/calendar/service";
import { getCalendarConnection } from "@/lib/db/calendar";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

// Today's meeting prep: calls starting within the next half hour, with the notes about them.
export const GET = withAuth(async () => {
  if (!(await getCalendarConnection())) return Response.json({ connected: false, calls: [] }, { headers });
  try {
    return Response.json({ connected: true, calls: await upcomingCalls() }, { headers });
  } catch (error) {
    return calendarFailure(error, "read");
  }
});
