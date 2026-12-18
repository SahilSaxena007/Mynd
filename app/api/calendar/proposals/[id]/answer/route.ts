import { withAuth } from "@/lib/auth";
import { calendarFailure } from "@/lib/calendar/http";
import { answerBooking } from "@/lib/calendar/propose";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };

// The answer to the one follow-up question. A second question is never asked.
export async function POST(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    if (!uuid.test(id)) return Response.json({ error: "Proposal not found." }, { status: 404, headers });
    const body = await req.json().catch(() => null) as { answer?: unknown } | null;
    const answer = typeof body?.answer === "string" ? body.answer.trim() : "";
    if (!answer || answer.length > 1000) return Response.json({ error: "Type an answer." }, { status: 400, headers });
    try {
      const result = await answerBooking(id, answer);
      if (result.ok) return Response.json({ proposal: result.proposal }, { headers });
      return result.reason === "gone" ? Response.json({ error: "Proposal not found." }, { status: 404, headers })
        : Response.json({ error: "There was no question to answer." }, { status: 409, headers });
    } catch (error) {
      return calendarFailure(error, "answer");
    }
  })(req);
}
