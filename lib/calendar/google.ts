import { identityFromIdToken, redirectUri, type GoogleIdentity } from "../google-auth";
import { addMinutesLocal } from "./time";

// B7: Google Calendar over plain HTTPS (no SDK). Calendar access is asked for separately from
// sign-in, through the same registered callback; `calendar.events` only (read and write events,
// nothing about the calendars themselves).
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const CALENDAR_STATE_COOKIE = "mynd_calendar_state";

export class CalendarRevokedError extends Error {}

export function calendarAuthorizationUrl(req: Request, state: string, loginHint: string | null): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  const params = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!.trim(), redirect_uri: redirectUri(req),
    response_type: "code", scope: `openid email ${CALENDAR_SCOPE}`, state, access_type: "offline",
    prompt: "consent", include_granted_scopes: "true" });
  if (loginHint) params.set("login_hint", loginHint);
  url.search = params.toString();
  return url.toString();
}

async function tokenRequest(fields: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(), ...fields }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (response.status === 400 && body.error === "invalid_grant") throw new CalendarRevokedError("Calendar access was withdrawn.");
  if (!response.ok) throw new Error(`Google token request failed (HTTP ${response.status}).`);
  return body;
}

export type CalendarGrant = { identity: GoogleIdentity; refreshToken: string; scope: string };

export async function exchangeCalendarCode(req: Request, code: string): Promise<CalendarGrant> {
  const body = await tokenRequest({ code, redirect_uri: redirectUri(req), grant_type: "authorization_code" });
  if (typeof body.id_token !== "string") throw new Error("Google returned no ID token.");
  const identity = identityFromIdToken(body.id_token, process.env.GOOGLE_CLIENT_ID!.trim());
  const scope = typeof body.scope === "string" ? body.scope : "";
  if (!scope.split(" ").includes(CALENDAR_SCOPE)) throw new Error("missing_scope");
  if (typeof body.refresh_token !== "string" || !body.refresh_token) throw new Error("Google returned no refresh token.");
  return { identity, refreshToken: body.refresh_token, scope };
}

export async function accessToken(refreshToken: string): Promise<string> {
  const body = await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
  if (typeof body.access_token !== "string") throw new Error("Google returned no access token.");
  return body.access_token;
}

export type CalendarPerson = { name: string; email: string; self: boolean };
export type CalendarEvent = { id: string; title: string; start: string; end: string; allDay: boolean; attendees: CalendarPerson[] };

type RawEvent = {
  id?: string; summary?: string; status?: string;
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string };
  attendees?: { email?: string; displayName?: string; self?: boolean; resource?: boolean }[];
};

export function toCalendarEvent(raw: RawEvent): CalendarEvent | null {
  if (!raw.id || raw.status === "cancelled") return null;
  const start = raw.start?.dateTime ?? raw.start?.date;
  const end = raw.end?.dateTime ?? raw.end?.date;
  if (!start || !end) return null;
  const attendees = (raw.attendees ?? []).filter((person) => !person.resource && person.email)
    .map((person) => ({ name: person.displayName?.trim() ?? "", email: person.email!, self: person.self === true }));
  return { id: raw.id, title: raw.summary?.trim() || "(No title)", start, end, allDay: !raw.start?.dateTime, attendees };
}

// 401: the grant is gone. A 403 is usually the Calendar API not being switched on for the Google
// project (accessNotConfigured), which reconnecting will not fix, so its reason is kept.
async function failure(response: Response, what: string): Promise<never> {
  if (response.status === 401) throw new CalendarRevokedError("Calendar access was withdrawn.");
  const body = await response.json().catch(() => ({})) as { error?: { errors?: { reason?: string }[] } };
  const reason = body.error?.errors?.[0]?.reason ?? "unknown";
  throw new Error(`Google Calendar ${what} failed (HTTP ${response.status}, ${reason}).`);
}

const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

export async function listEvents(token: string, from: Date, to: Date): Promise<CalendarEvent[]> {
  const url = new URL(API);
  url.search = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true",
    orderBy: "startTime", maxResults: "25" }).toString();
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) await failure(response, "read");
  const body = await response.json() as { items?: RawEvent[] };
  return (body.items ?? []).map(toCalendarEvent).filter((event): event is CalendarEvent => event !== null);
}

export type NewEvent = {
  id: string; title: string; startLocal: string; durationMinutes: number; timeZone: string;
  attendees: { name: string; email: string }[]; sendInvites: boolean;
};

// Google's event id may be chosen by the caller (base32hex: 0-9, a-v). A proposal's uuid without its
// dashes is valid, so approving twice can never make two events: the second insert is a 409.
export function eventIdFor(proposalId: string): string {
  return proposalId.replaceAll("-", "").toLowerCase();
}

export function eventBody(event: NewEvent) {
  const attendees = event.attendees.filter((person) => person.email)
    .map((person) => ({ email: person.email, ...(person.name ? { displayName: person.name } : {}) }));
  return {
    id: eventIdFor(event.id), summary: event.title,
    start: { dateTime: `${event.startLocal}:00`, timeZone: event.timeZone },
    end: { dateTime: `${addMinutesLocal(event.startLocal, event.durationMinutes)}:00`, timeZone: event.timeZone },
    ...(attendees.length ? { attendees } : {}),
  };
}

export async function insertEvent(token: string, event: NewEvent): Promise<{ id: string; created: boolean }> {
  const url = new URL(API);
  url.searchParams.set("sendUpdates", event.sendInvites ? "all" : "none");
  const response = await fetch(url, { method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(eventBody(event)) });
  if (response.status === 409) return { id: eventIdFor(event.id), created: false };
  if (!response.ok) await failure(response, "write");
  const body = await response.json() as { id?: string };
  return { id: body.id ?? eventIdFor(event.id), created: true };
}
