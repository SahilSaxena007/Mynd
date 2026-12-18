import { withAuth } from "@/lib/auth";
import { summarizeMeeting } from "@/lib/meetings/summarize";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };
const refusals = {
  gone: [404, "Meeting not found."], not_named: [409, "Name the meeting first."],
  filed: [409, "This meeting is already filed."], empty: [422, "Nothing was said to summarise."],
} as const;

export async function POST(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    if (!uuid.test(id)) return Response.json({ error: refusals.gone[1] }, { status: 404, headers });
    try {
      const result = await summarizeMeeting(id);
      if (result.ok) return Response.json({ ok: true }, { headers });
      const [status, error] = refusals[result.reason];
      return Response.json({ error }, { status, headers });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/CALL_CAP|exceeded/.test(message)) return Response.json({ error: "Today's limit for summaries is reached. Try tomorrow." }, { status: 429, headers });
      console.error("Meeting summary failed:", message.slice(0, 200));
      return Response.json({ error: "Could not write the summary. Try again." }, { status: 502, headers });
    }
  })(req);
}
