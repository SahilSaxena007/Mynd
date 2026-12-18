import { withAuth } from "@/lib/auth";
import { calendarFailure } from "@/lib/calendar/http";
import { approveProposal } from "@/lib/calendar/service";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };

// The approval tap: the only route that writes to a calendar.
export async function POST(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    if (!uuid.test(id)) return Response.json({ error: "Proposal not found." }, { status: 404, headers });
    try {
      const result = await approveProposal(id);
      if (result.ok) return Response.json({ proposal: result.proposal }, { headers });
      if (result.reason === "busy") return Response.json({ error: "Already adding it. One moment." }, { status: 409, headers });
      return result.reason === "incomplete" ? Response.json({ error: "Pick a day and time first." }, { status: 409, headers })
        : Response.json({ error: "Proposal not found." }, { status: 404, headers });
    } catch (error) {
      return calendarFailure(error, "write");
    }
  })(req);
}
