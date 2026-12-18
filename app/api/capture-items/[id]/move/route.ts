import { withAuth } from "@/lib/auth";
import { moveCaptureItem, type MoveTarget } from "@/lib/db/receipts";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };
const refusals = {
  gone: [404, "That item is gone."],
  not_filed: [409, "That item is still waiting for you in Quick Calls."],
  same_note: [400, "It's already there."],
  target_gone: [400, "That place no longer exists. Choose another."],
} as const;

export async function POST(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    if (!uuid.test(id)) return Response.json({ error: "That item is gone." }, { status: 404, headers });
    let input: unknown;
    try { input = await req.json(); } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400, headers });
    }
    const record = input && typeof input === "object" ? input as Record<string, unknown> : {};
    const keys = Object.keys(record);
    let target: MoveTarget | null = null;
    if (keys.length === 1 && typeof record.noteId === "string" && uuid.test(record.noteId)) target = { noteId: record.noteId };
    if (keys.length === 1 && typeof record.folderId === "string" && uuid.test(record.folderId)) target = { folderId: record.folderId };
    if (!target) return Response.json({ error: "Send exactly one of noteId or folderId." }, { status: 400, headers });
    const result = await moveCaptureItem(id, target);
    if (result.ok) return Response.json(result, { headers });
    const [status, error] = refusals[result.reason];
    return Response.json({ error }, { status, headers });
  })(req);
}
