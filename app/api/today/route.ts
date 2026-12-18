import { withAuth } from "@/lib/auth";
import { getFiledSince, getResurfaced } from "@/lib/db/today";
import { countUnnamedMeetings } from "@/lib/db/meetings";

const headers = { "Cache-Control": "no-store" };
const WEEK_MS = 7 * 86_400_000;

// The device sends its own start of yesterday and its local date, so "since yesterday" and "the
// same idea all day" follow the person's clock, not the server's.
export const GET = withAuth(async (req) => {
  const url = new URL(req.url);
  const since = new Date(url.searchParams.get("since") ?? "");
  const day = url.searchParams.get("day") ?? "";
  if (Number.isNaN(since.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return Response.json({ error: "since (ISO time) and day (YYYY-MM-DD) are required." }, { status: 400, headers });
  }
  const floor = new Date(Date.now() - WEEK_MS);
  const [filed, resurfaced, meetingsToName] = await Promise.all([
    getFiledSince(since < floor ? floor : since), getResurfaced(day), countUnnamedMeetings()]);
  return Response.json({ filed, resurfaced, meetingsToName }, { headers });
});
