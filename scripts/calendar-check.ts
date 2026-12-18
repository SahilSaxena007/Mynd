// B7: Google Calendar. Offline: the refresh token is sealed, booking output is checked (no invented
// emails or people, no past dates, at most one question), the event sent to Google is exactly the
// approved proposal, and only the approval path can write. With --database (CI): a consent request is
// one-use, owned and expiring; connections and proposals are the owner's alone; approving twice
// writes one event; a failed write leaves the proposal to approve again. Google is a local fake.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadEnvConfig } from "@next/env";
import { openToken, sealToken } from "../lib/calendar/crypto";
import { checkBooking, type BookingOutput } from "../lib/calendar/propose";
import { addMinutesLocal, daysFrom, localNow, validLocal, validTimeZone } from "../lib/calendar/time";
import { eventBody, eventIdFor, toCalendarEvent } from "../lib/calendar/google";
import { prepTerms } from "../lib/calendar/service";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);

const booking = (over: Partial<BookingOutput>): BookingOutput => ({ title: "Call with Priya", date: "2026-12-24", time: "15:00",
  duration_minutes: 30, attendees: [], send_invites: "unsaid", question: "", ...over });

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

function offline() {
  const saved = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_SECRET = "client-secret-one";
  delete process.env.CALENDAR_TOKEN_KEY;
  const sealed = sealToken("1//refresh-token");
  assert.ok(!sealed.includes("refresh-token"));
  assert.notEqual(sealToken("1//refresh-token"), sealed);
  assert.equal(openToken(sealed), "1//refresh-token");
  const [v, iv, tag, body] = sealed.split(".");
  const flipped = Buffer.from(body, "base64url"); flipped[0] ^= 1;
  assert.throws(() => openToken([v, iv, tag, flipped.toString("base64url")].join(".")));
  process.env.GOOGLE_CLIENT_SECRET = "client-secret-two";
  assert.throws(() => openToken(sealed));
  process.env.CALENDAR_TOKEN_KEY = "override";
  assert.equal(openToken(sealToken("x")), "x");
  delete process.env.CALENDAR_TOKEN_KEY;
  process.env.GOOGLE_CLIENT_SECRET = saved;
  pass("the refresh token is stored sealed (AES-GCM): unreadable, tamper-evident, and useless under another key");

  assert.ok(validLocal("2026-12-24T15:00") && !validLocal("2026-02-30T10:00") && !validLocal("2026-12-24T24:00") && !validLocal("2026-12-24 15:00"));
  assert.equal(addMinutesLocal("2026-12-31T23:45", 30), "2027-01-01T00:15");
  assert.equal(daysFrom("2026-12-18", "2027-01-01"), 14);
  assert.deepEqual(localNow("Asia/Kolkata", new Date("2026-12-18T20:00:00Z")), { date: "2026-12-19", time: "01:30", weekday: "Saturday" });
  assert.ok(validTimeZone("Europe/London") && !validTimeZone("Mars/Base") && !validTimeZone(""));
  pass("times stay wall-clock in the person's zone: real dates only, minutes carry over midnight and the year");

  const words = "Book a call with Priya Thursday at 3, invite priya@example.com and Dan";
  const kept = checkBooking(booking({ attendees: [{ name: "Priya", email: "priya@example.com" }, { name: "Dan", email: "dan@example.com" },
    { name: "Ghost", email: "" }, { name: "priya", email: "priya@example.com" }], send_invites: "yes" }), words, "2026-12-18", true);
  assert.deepEqual(kept.attendees, [{ name: "Priya", email: "priya@example.com" }, { name: "Dan", email: "" }]);
  assert.equal(kept.sendInvites, true);
  assert.equal(kept.startLocal, "2026-12-24T15:00");
  assert.equal(kept.question, null);
  pass("a person is kept only if named, an email only if spelled out; invented ones are dropped, repeats once");

  assert.equal(checkBooking(booking({ date: "2026-12-17" }), words, "2026-12-18", true).startLocal, null);
  assert.equal(checkBooking(booking({ date: "2028-01-01" }), words, "2026-12-18", true).startLocal, null);
  assert.equal(checkBooking(booking({ time: "3pm" }), words, "2026-12-18", true).startLocal, null);
  assert.equal(checkBooking(booking({ time: "" }), words, "2026-12-18", true).question, "When should it be?");
  assert.equal(checkBooking(booking({ time: "", question: "What time on Thursday?" }), words, "2026-12-18", true).question, "What time on Thursday?");
  assert.equal(checkBooking(booking({ time: "", question: "What time?" }), words, "2026-12-18", false).question, null);
  pass("no past day, nothing past a year, no half-read time; a missing time is asked once, and never twice");

  assert.equal(checkBooking(booking({ send_invites: "yes", attendees: [{ name: "Priya", email: "" }] }), words, "2026-12-18", true).sendInvites, false);
  assert.equal(checkBooking(booking({ duration_minutes: 2 }), words, "2026-12-18", true).durationMinutes, 30);
  assert.equal(checkBooking(booking({ duration_minutes: 45 }), words, "2026-12-18", true).durationMinutes, 45);
  assert.equal(checkBooking(booking({ title: " ", attendees: [{ name: "Dan", email: "" }] }), words, "2026-12-18", true).title, "Call with Dan");
  pass("invites need an email; lengths stay 5 minutes to 12 hours; a blank title gets a plain one");

  const id = randomUUID();
  const sent = eventBody({ id, title: "Call with Priya", startLocal: "2026-12-24T15:00", durationMinutes: 45, timeZone: "Europe/London",
    attendees: [{ name: "Priya", email: "priya@example.com" }, { name: "Dan", email: "" }], sendInvites: true });
  assert.match(eventIdFor(id), /^[a-v0-9]{5,1024}$/);
  assert.deepEqual(sent, { id: eventIdFor(id), summary: "Call with Priya",
    start: { dateTime: "2026-12-24T15:00:00", timeZone: "Europe/London" }, end: { dateTime: "2026-12-24T15:45:00", timeZone: "Europe/London" },
    attendees: [{ email: "priya@example.com", displayName: "Priya" }] });
  pass("the event sent is exactly the approved proposal, with an id fixed by the proposal (a second send is a duplicate)");

  assert.equal(toCalendarEvent({ id: "a", status: "cancelled", start: { dateTime: "x" }, end: { dateTime: "y" } }), null);
  const event = toCalendarEvent({ id: "b", summary: "Deck review with Priya", start: { dateTime: "2026-12-18T15:00:00Z" },
    end: { dateTime: "2026-12-18T15:30:00Z" }, attendees: [{ email: "me@x.com", self: true }, { email: "priya@x.com", displayName: "Priya Shah" },
      { email: "room@x.com", resource: true }] })!;
  assert.deepEqual(event.attendees.map((person) => person.email), ["me@x.com", "priya@x.com"]);
  assert.deepEqual(prepTerms(event), ["Priya Shah", "Priya", "Deck"]);
  pass("calendar events: cancelled ones and rooms are ignored; prep searches the people and the subject");

  const writers = files("app").concat(files("lib")).filter((path) => /\binsertEvent\(/.test(readFileSync(path, "utf8")));
  assert.deepEqual(writers.map((path) => path.replaceAll("\\", "/")).sort(), ["lib/calendar/google.ts", "lib/calendar/service.ts"]);
  const service = readFileSync("lib/calendar/service.ts", "utf8");
  assert.equal(service.match(/\binsertEvent\(/g)?.length, 1);
  assert.ok(/approveProposal[\s\S]*beginApproval[\s\S]*insertEvent/.test(service));
  const routes = files("app/api").filter((path) => /approveProposal\(/.test(readFileSync(path, "utf8")));
  assert.deepEqual(routes.map((path) => path.replaceAll("\\", "/")), ["app/api/calendar/proposals/[id]/approve/route.ts"]);
  pass("the calendar is written in one place, after the approval is taken, from one route: Approve");
}

type Fetch = typeof fetch;

async function database() {
  const { closeDb } = await import("../lib/db/client");
  const { CHECK_OWNER, withOwner } = await import("../lib/db/owner");
  const c = await import("../lib/db/calendar");
  const q = await import("../lib/db/queries");
  const service = await import("../lib/calendar/service");
  const { withOrganizeCheckSchema } = await import("../lib/db/organize-check-support");
  const support = await import("../lib/db/beta-check-support");
  const hash = (state: string) => createHash("sha256").update(state).digest("hex");
  process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "check-client";
  process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "check-secret";

  // A fake Google: token refreshes and event inserts are counted; a repeated event id is a 409.
  const realFetch: Fetch = globalThis.fetch;
  const inserted = new Map<string, unknown>();
  let failWrites = false;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "access", expires_in: 3600 });
    if (url.startsWith("https://www.googleapis.com/calendar/v3/calendars/primary/events") && init?.method === "POST") {
      if (failWrites) return Response.json({ error: { errors: [{ reason: "backendError" }] } }, { status: 503 });
      const event = JSON.parse(String(init.body)) as { id: string };
      if (inserted.has(event.id)) return Response.json({ error: { errors: [{ reason: "duplicate" }] } }, { status: 409 });
      inserted.set(event.id, event);
      return Response.json({ id: event.id });
    }
    throw new Error(`Unexpected request in calendar check: ${url}`);
  }) as Fetch;

  try {
    await withOrganizeCheckSchema(async () => {
      const other = randomUUID();
      await support.insertCheckUser(other);
      await support.setCheckUserGoogle(CHECK_OWNER, "sub-owner", "owner@example.com");

      await withOwner(CHECK_OWNER, () => c.createCalendarRequest(hash("state-1")));
      assert.equal(await c.claimCalendarRequest(hash("state-wrong")), null);
      assert.equal(await c.claimCalendarRequest(hash("state-1")), CHECK_OWNER);
      assert.equal(await c.claimCalendarRequest(hash("state-1")), null);
      await withOwner(CHECK_OWNER, () => c.createCalendarRequest(hash("state-2")));
      await support.expireOAuthRequest(hash("state-2"));
      assert.equal(await c.claimCalendarRequest(hash("state-2")), null);
      pass("a calendar consent request names its account, works once, and expires");

      await withOwner(CHECK_OWNER, async () => {
        assert.equal((await c.getOwnerGoogleAccount()).googleSub, "sub-owner");
        await c.saveCalendarConnection("owner@example.com", sealToken("refresh-1"), "scope");
        await c.saveCalendarConnection("owner@example.com", sealToken("refresh-2"), "scope");
        assert.equal(openToken((await c.getCalendarConnection())!.sealedToken), "refresh-2");
      });
      await withOwner(other, async () => {
        assert.equal(await c.getCalendarConnection(), null);
        await assert.rejects(service.approveProposal(randomUUID()).then((result) => { if (!result.ok) throw new Error(result.reason); }));
      });
      pass("one live connection per account, the newest; another account sees none of it");

      const fields = { title: "Call with Priya", startLocal: "2026-12-24T15:00", durationMinutes: 30,
        attendees: [{ name: "Priya", email: "priya@example.com" }], sendInvites: false, question: null };
      const ids = await withOwner(CHECK_OWNER, async () => {
        const ready = await c.createProposal("call with Priya thursday at 3", "Europe/London", fields);
        const open = await c.createProposal("call with Dan", "Europe/London", { ...fields, startLocal: null, question: "When should it be?" });
        const note = await q.createNote({ folderId: (await q.createFolder({ name: "Work", slug: "work" })).id,
          title: "Priya — pricing", body: "Ask Priya about the 50% discount_code" });
        return { ready: ready.id, open: open.id, note: note.id };
      });
      await withOwner(other, async () => {
        assert.equal(await c.getProposal(ids.ready), null);
        assert.deepEqual(await c.listOpenProposals(), []);
        assert.equal(await c.beginApproval(ids.ready), null);
        assert.equal(await c.dismissProposal(ids.ready), false);
        assert.equal(await c.editProposal(ids.ready, { ...fields, title: "Hijacked" }), null);
        assert.deepEqual(await c.findNotesMentioning(["Priya"]), []);
      });
      pass("proposals and prep notes are the owner's alone: another account can't read, edit, approve or dismiss them");

      await withOwner(CHECK_OWNER, async () => {
        assert.deepEqual(await service.approveProposal(ids.open), { ok: false, reason: "incomplete" });
        assert.equal(inserted.size, 0);
        assert.equal((await c.answerProposal(ids.open, "Friday 10am", { ...fields, startLocal: "2026-12-25T10:00" }))!.question, null);
        assert.equal(await c.answerProposal(ids.open, "again", fields), null);
        pass("a proposal with no time can't be approved; the follow-up question is answered once, then never again");

        const [first, second] = await Promise.all([service.approveProposal(ids.ready), service.approveProposal(ids.ready)]);
        assert.ok(first.ok && (second.ok || second.reason === "busy"));
        assert.equal(inserted.size, 1);
        assert.equal((await c.getProposal(ids.ready))!.status, "approved");
        assert.equal(await c.editProposal(ids.ready, fields), null);
        assert.equal(await c.dismissProposal(ids.ready), false);
        pass("two approval taps at once write one event; an approved proposal can't be changed or dismissed");

        failWrites = true;
        await assert.rejects(service.approveProposal(ids.open));
        assert.equal((await c.getProposal(ids.open))!.status, "proposed");
        failWrites = false;
        await support.strandApproval(ids.open);
        assert.ok((await service.approveProposal(ids.open)).ok);
        await support.strandApproval(ids.open);
        assert.equal(inserted.size, 2);
        pass("a failed write leaves the proposal to approve again; a crash mid-approval is retried without a second event");

        assert.deepEqual((await c.findNotesMentioning(["Priya", "pr", "discount_code"])).map((note) => note.id), [ids.note]);
        assert.deepEqual(await c.findNotesMentioning(["50%d", "ab_k"]), []);
        assert.deepEqual(await c.findNotesMentioning(["count_"]), [{ id: ids.note, title: "Priya — pricing" }]);
        pass("prep finds the notes that name the people; search terms are literal, never patterns");

        assert.ok(await c.revokeCalendarConnection());
        assert.equal(await c.getCalendarConnection(), null);
        await assert.rejects(service.upcomingCalls(), service.CalendarNotConnectedError);
        pass("disconnecting stops every calendar read and write at once");
      });
    });
  } finally {
    globalThis.fetch = realFetch;
    await closeDb();
  }
}

async function main() {
  offline();
  if (process.argv.includes("--database")) { loadEnvConfig(process.cwd()); await database(); }
  console.log(`All ${passed} calendar checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
