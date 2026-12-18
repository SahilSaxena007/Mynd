import { withAuth } from "@/lib/auth";
import { validLocal } from "@/lib/calendar/time";
import { editProposal, getProposal, type Attendee } from "@/lib/db/calendar";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const headers = { "Cache-Control": "no-store" };
const notFound = () => Response.json({ error: "Proposal not found." }, { status: 404, headers });

export async function GET(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    const proposal = uuid.test(id) ? await getProposal(id) : null;
    return proposal ? Response.json({ proposal }, { headers }) : notFound();
  })(req);
}

// The person's own corrections: everything here comes from them, so it is checked for shape only.
export async function PATCH(req: Request, context: Context) {
  return withAuth(async () => {
    const { id } = await context.params;
    if (!uuid.test(id)) return notFound();
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const title = typeof body?.title === "string" ? body.title.trim().replace(/\s+/g, " ") : "";
    const startLocal = body?.startLocal === null || body?.startLocal === "" ? null : body?.startLocal;
    const duration = body?.durationMinutes;
    const rawPeople = Array.isArray(body?.attendees) ? body.attendees : null;
    const attendees: Attendee[] | null = rawPeople && rawPeople.length <= 20 && rawPeople.every((person) =>
      person && typeof person === "object" && typeof person.name === "string" && typeof person.email === "string"
      && person.name.length <= 80 && (person.email === "" || EMAIL.test(person.email)))
      ? rawPeople.map((person) => ({ name: person.name.trim(), email: person.email.trim() })) : null;
    if (!title || title.length > 120 || (startLocal !== null && !validLocal(startLocal))
      || !Number.isInteger(duration) || (duration as number) < 5 || (duration as number) > 720
      || !attendees || typeof body?.sendInvites !== "boolean") {
      return Response.json({ error: "Check the title, time, length and people." }, { status: 400, headers });
    }
    const proposal = await editProposal(id, { title, startLocal: startLocal as string | null, durationMinutes: duration as number,
      attendees, sendInvites: body.sendInvites && attendees.some((person) => person.email) });
    return proposal ? Response.json({ proposal }, { headers })
      : Response.json({ error: "This proposal can't be changed now." }, { status: 409, headers });
  })(req);
}
