import { withAuth } from "@/lib/auth";
import { fileMeeting } from "@/lib/db/meetings";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };
const refusals = {
  gone: [404, "Meeting not found."], not_ready: [409, "Write the summary first."],
  filed: [409, "This meeting is already filed."], no_folder: [400, "That folder no longer exists."],
} as const;

// The device sends the meeting's date as it reads it, so the note title uses the person's calendar.
export async function POST(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    let input: { folderId?: unknown; date?: unknown };
    try { input = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400, headers }); }
    if (!uuid.test(id)) return Response.json({ error: refusals.gone[1] }, { status: 404, headers });
    if (typeof input.folderId !== "string" || !uuid.test(input.folderId) || typeof input.date !== "string"
      || !/^[\p{L}\p{N} ,.]{3,40}$/u.test(input.date)) {
      return Response.json({ error: "Send folderId and date." }, { status: 400, headers });
    }
    const result = await fileMeeting(id, input.folderId, input.date);
    if (result.ok) return Response.json(result, { headers });
    const [status, error] = refusals[result.reason];
    return Response.json({ error }, { status, headers });
  })(req);
}
