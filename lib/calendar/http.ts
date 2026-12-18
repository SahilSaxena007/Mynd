import { CalendarNotConnectedError } from "./service";

const headers = { "Cache-Control": "no-store" };

// One answer for every calendar failure a route can meet, worded for the screen.
export function calendarFailure(error: unknown, what: string): Response {
  if (error instanceof CalendarNotConnectedError) return Response.json({ error: error.message, notConnected: true }, { status: 409, headers });
  const message = error instanceof Error ? error.message : "";
  if (/CALL_CAP|exceeded/.test(message)) return Response.json({ error: "Today's limit is reached. Try tomorrow." }, { status: 429, headers });
  console.error(`Calendar ${what} failed:`, message.slice(0, 200));
  if (/accessNotConfigured/.test(message)) return Response.json({ error: "Google Calendar isn't switched on for this app yet." }, { status: 502, headers });
  return Response.json({ error: "Google Calendar didn't answer. Try again." }, { status: 502, headers });
}
