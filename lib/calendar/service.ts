import { abortApproval, beginApproval, finishApproval, findNotesMentioning, getCalendarConnection, getProposal,
  revokeCalendarConnection, type Proposal } from "../db/calendar";
import { openToken } from "./crypto";
import { accessToken, CalendarRevokedError, insertEvent, listEvents, type CalendarEvent } from "./google";

export class CalendarNotConnectedError extends Error {}

// Every Google call goes through here: the owner's live connection, its token opened only in memory.
// A grant Google says is gone marks the connection revoked, so the screen asks to connect again.
async function withCalendar<T>(fn: (token: string) => Promise<T>): Promise<T> {
  const connection = await getCalendarConnection();
  if (!connection) throw new CalendarNotConnectedError("Calendar is not connected.");
  try {
    return await fn(await accessToken(openToken(connection.sealedToken)));
  } catch (error) {
    if (error instanceof CalendarRevokedError || (error instanceof Error && error.message === "Unreadable calendar token.")) {
      await revokeCalendarConnection();
      throw new CalendarNotConnectedError("Calendar access was withdrawn. Connect it again.");
    }
    throw error;
  }
}

export const PREP_MINUTES = 30;

export type PrepCall = { id: string; title: string; start: string; people: string[]; notes: { id: string; title: string }[] };

const personName = (person: { name: string; email: string }) => person.name || person.email.split("@")[0];

// Words worth searching notes for: the people's names and the title's longer words.
export function prepTerms(event: CalendarEvent): string[] {
  const people = event.attendees.filter((person) => !person.self).flatMap((person) =>
    [person.name, person.name.split(" ")[0]].filter(Boolean));
  const stop = new Set(["call", "meeting", "with", "sync", "catch", "chat", "weekly", "daily", "review", "the", "and", "for"]);
  const words = event.title.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 4 && !stop.has(word.toLowerCase()));
  return [...new Set([...people, ...words])];
}

// Meeting prep: timed events starting within the next half hour, each with the notes that name its
// people or subject.
export async function upcomingCalls(now = new Date()): Promise<PrepCall[]> {
  const events = await withCalendar((token) => listEvents(token, now, new Date(now.getTime() + PREP_MINUTES * 60_000)));
  const soon = events.filter((event) => !event.allDay && new Date(event.start).getTime() >= now.getTime() - 60_000);
  return Promise.all(soon.slice(0, 3).map(async (event) => ({
    id: event.id, title: event.title, start: event.start,
    people: event.attendees.filter((person) => !person.self).map(personName),
    notes: await findNotesMentioning(prepTerms(event)),
  })));
}

// B5 naming: the people on the calendar event that was running when the meeting was recorded.
export async function namesAround(capturedAt: Date): Promise<string[]> {
  const margin = 15 * 60_000;
  const events = await withCalendar((token) =>
    listEvents(token, new Date(capturedAt.getTime() - margin), new Date(capturedAt.getTime() + margin)));
  const at = capturedAt.getTime();
  const running = events.filter((event) => !event.allDay
    && new Date(event.start).getTime() - margin <= at && at <= new Date(event.end).getTime() + margin);
  const names = running.flatMap((event) => event.attendees.filter((person) => !person.self).map(personName));
  return [...new Set(names.map((name) => name.trim()).filter((name) => name && name.length <= 60 && !name.includes(":")))].slice(0, 12);
}

export type ApproveResult = { ok: true; proposal: Proposal } | { ok: false; reason: "gone" | "incomplete" | "busy" };

// The only path that writes to anyone's calendar, and it starts from the person's approval tap.
export async function approveProposal(id: string): Promise<ApproveResult> {
  const held = await beginApproval(id);
  if (!held) {
    const proposal = await getProposal(id);
    if (proposal?.status === "approved") return { ok: true, proposal };
    if (proposal?.status === "approving") return { ok: false, reason: "busy" };
    return { ok: false, reason: proposal && proposal.status === "proposed" ? "incomplete" : "gone" };
  }
  try {
    const event = await withCalendar((token) => insertEvent(token, { id: held.id, title: held.title,
      startLocal: held.startLocal!, durationMinutes: held.durationMinutes, timeZone: held.timeZone,
      attendees: held.attendees, sendInvites: held.sendInvites }));
    await finishApproval(id, event.id);
  } catch (error) {
    await abortApproval(id);
    throw error;
  }
  return { ok: true, proposal: (await getProposal(id))! };
}
