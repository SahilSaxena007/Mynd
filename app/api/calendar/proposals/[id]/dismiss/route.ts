import { withAuth } from "@/lib/auth";
import { dismissProposal } from "@/lib/db/calendar";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    const ok = uuid.test(id) && await dismissProposal(id);
    return ok ? Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
      : Response.json({ error: "Proposal not found." }, { status: 404 });
  })(req);
}
