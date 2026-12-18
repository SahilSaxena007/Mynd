import { withAuth } from "@/lib/auth";
import { saveSharedLink } from "@/lib/db/links";
import { fetchVideoInfo, linkCaptureBody, readShare, thumbnailUrl, watchUrl } from "@/lib/links/youtube";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

// B8: a link shared into Mynd (the web app's share target, or the Android app). YouTube only in the
// beta. Saved as a capture of kind 'link', which the organiser files whole, like a thought.
export const POST = withAuth(async (req) => {
  const input = await req.json().catch(() => null) as Record<string, unknown> | null;
  const parts = ["title", "text", "url"].map((key) => typeof input?.[key] === "string" ? (input[key] as string).trim() : "");
  const shared = parts.filter(Boolean).join("\n");
  if (!shared || shared.length > 4000) return Response.json({ error: "Nothing was shared." }, { status: 400, headers });
  const found = readShare(shared);
  if (!found) return Response.json({ error: "Only YouTube links can be shared into Mynd for now." }, { status: 422, headers });
  const info = await fetchVideoInfo(found.id);
  const device = input?.device === "phone" || input?.device === "laptop" ? input.device : undefined;
  const saved = await saveSharedLink(watchUrl(found.id), linkCaptureBody(found.id, info, found.extra), device);
  return Response.json({ id: saved.id, repeated: saved.repeated, title: info?.title ?? null, channel: info?.channel ?? null,
    thumbnail: thumbnailUrl(found.id) }, { status: saved.repeated ? 200 : 201, headers });
});
