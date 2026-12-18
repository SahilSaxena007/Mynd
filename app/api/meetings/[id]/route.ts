import { withAuth } from "@/lib/auth";
import { getMeeting, nameMeeting } from "@/lib/db/meetings";
import { cleanSpeakers, speakerNumbers } from "@/lib/meetings/transcript";
import { getCalendarConnection } from "@/lib/db/calendar";
import { namesAround } from "@/lib/calendar/service";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };
const missing = () => Response.json({ error: "Meeting not found." }, { status: 404, headers });

export async function GET(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    const meeting = uuid.test(id) ? await getMeeting(id) : null;
    if (!meeting) return missing();
    // B7: the people on the calendar event running when it was recorded, offered as one-tap names.
    // The person still picks; a calendar that can't be read just offers none.
    let calendarNames: string[] = [];
    if (!meeting.filed && await getCalendarConnection()) {
      calendarNames = await namesAround(new Date(meeting.capturedAt)).catch((error: unknown) => {
        console.error("Calendar names failed:", error instanceof Error ? error.message.slice(0, 200) : "unknown");
        return [];
      });
    }
    return Response.json({ meeting, speakerNumbers: speakerNumbers(meeting.body), calendarNames }, { headers });
  })(req);
}

// "Who was it with, and what was it about?" Names come only from here: typed or tapped by the person.
export async function PUT(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    if (!uuid.test(id)) return missing();
    let input: { title?: unknown; speakers?: unknown };
    try { input = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400, headers }); }
    const meeting = await getMeeting(id);
    if (!meeting) return missing();
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const speakers = cleanSpeakers(input.speakers, speakerNumbers(meeting.body));
    if (!title || title.length > 120 || /[\r\n]/.test(title)) {
      return Response.json({ error: "Say what it was about, in one line (up to 120 characters)." }, { status: 400, headers });
    }
    if (!speakers) return Response.json({ error: "Names must be one line, up to 60 characters, for speakers in this meeting." }, { status: 400, headers });
    const result = await nameMeeting(id, title, speakers);
    if (result.ok) return Response.json({ ok: true }, { headers });
    return result.reason === "gone" ? missing() : Response.json({ error: "This meeting is already filed." }, { status: 409, headers });
  })(req);
}
