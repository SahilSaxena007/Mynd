import { withAuth } from "@/lib/auth";
import { updateFolderLook } from "@/lib/db/queries";
import { parseFolderLook } from "@/lib/spaces";

// B10: rename or recolour one of your spaces. Body: { name?, color? } (color from the Look A set).
type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };

export async function PATCH(req: Request, context: Context) {
  return withAuth(async () => {
    let input: unknown;
    try { input = await req.json(); } catch { return Response.json({ error: "Invalid JSON." }, { status: 400, headers }); }
    const change = parseFolderLook(input);
    if (typeof change === "string") return Response.json({ error: change }, { status: 400, headers });
    const { id } = await context.params;
    const folder = uuid.test(id) ? await updateFolderLook(id, change) : null;
    return folder ? Response.json({ folder }, { headers }) : Response.json({ error: "Space not found." }, { status: 404, headers });
  })(req);
}
