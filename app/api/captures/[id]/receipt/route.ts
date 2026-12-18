import { withAuth } from "@/lib/auth";
import { getReceipt } from "@/lib/db/receipts";

type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "no-store" };

export async function GET(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    const receipt = uuid.test(id) ? await getReceipt(id) : null;
    return receipt ? Response.json({ receipt }, { headers })
      : Response.json({ error: "Capture not found." }, { status: 404, headers });
  })(req);
}
