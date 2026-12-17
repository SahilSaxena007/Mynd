import { addToWaitlist } from "@/lib/db/waitlist";
import { normaliseEmail, normaliseSource } from "@/lib/waitlist/email";
import { clientKey, createRateLimiter } from "@/lib/waitlist/rate-limit";

// The only unauthenticated write in the app (B9). It reads nothing back, and every success looks
// the same (new address, repeat address, bot trap), so it can't be used to learn who signed up.
const limiter = createRateLimiter();
const maxBodyBytes = 1024;

const json = (body: object, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request): Promise<Response> {
  if (!limiter.allow(clientKey(req))) {
    return json({ error: "Too many tries. Please wait a few minutes." }, 429);
  }
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Send JSON." }, 415);
  }
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBodyBytes) return json({ error: "Too large." }, 413);
  let input: unknown;
  try {
    const text = await req.text();
    if (Buffer.byteLength(text) > maxBodyBytes) return json({ error: "Too large." }, 413);
    input = JSON.parse(text);
  } catch {
    return json({ error: "That doesn't look like an email address." }, 400);
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return json({ error: "That doesn't look like an email address." }, 400);
  }
  const fields = input as Record<string, unknown>;
  // Hidden field people never see; bots fill it. Answer as if it worked and store nothing.
  if (typeof fields.company === "string" && fields.company.trim()) return json({ ok: true }, 200);
  const email = normaliseEmail(fields.email);
  if (!email) return json({ error: "That doesn't look like an email address." }, 400);
  try {
    await addToWaitlist(email, normaliseSource(fields.source));
  } catch {
    // Never log the address or the driver's message (it can quote the row).
    console.error("Waitlist write failed.");
    return json({ error: "Something went wrong on our side. Please try again later." }, 500);
  }
  return json({ ok: true }, 200);
}
