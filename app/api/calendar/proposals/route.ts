import { withAuth } from "@/lib/auth";
import { calendarFailure } from "@/lib/calendar/http";
import { proposeBooking } from "@/lib/calendar/propose";
import { validTimeZone } from "@/lib/calendar/time";
import { getCalendarConnection, listOpenProposals } from "@/lib/db/calendar";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export const GET = withAuth(async () => Response.json({ proposals: await listOpenProposals() }, { headers }));

// "Book a call with Priya Thursday at 3" → a proposal to check and approve. Nothing is written to the
// calendar here.
export const POST = withAuth(async (req) => {
  const body = await req.json().catch(() => null) as { request?: unknown; timeZone?: unknown } | null;
  const request = typeof body?.request === "string" ? body.request.trim() : "";
  if (!request || request.length > 2000) return Response.json({ error: "Say what to book." }, { status: 400, headers });
  if (!validTimeZone(body?.timeZone)) return Response.json({ error: "Unknown time zone." }, { status: 400, headers });
  if (!(await getCalendarConnection())) return Response.json({ error: "Connect your calendar first.", notConnected: true }, { status: 409, headers });
  try {
    return Response.json({ proposal: await proposeBooking(request, body.timeZone as string) }, { status: 201, headers });
  } catch (error) {
    return calendarFailure(error, "proposal");
  }
});
