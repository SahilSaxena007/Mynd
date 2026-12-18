// B5: meetings. Offline: speakers are found and shown only by the person's names, names are checked,
// and a decision or to-do is kept only when its quote was really said. With --database (CI): the
// organiser never picks up a meeting; naming, summary and filing are the owner's alone; filing writes
// the note, provenance, receipts and the capture's status in one go, once. Zero model calls.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { cleanSpeakers, isMeetingBody, namedTranscript, quoteWasSaid, speakerNumbers, turns } from "../lib/meetings/transcript";
import { checkMeetingOutput } from "../lib/meetings/summarize";
import { meetingNoteBody } from "../lib/db/meetings";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);

const body = [
  "Meeting recording",
  "Speaker 1: Morning. So the deck, I think we cut the pricing slide.",
  "Speaker 2: Agreed, we drop the pricing slide and lead with the demo.",
  "Typed: ask about Q1 budget",
  "Speaker 1: I'll send you the new deck by Friday.",
  "Speaker 2: Great. I will book the room for Tuesday.",
].join("\n\n");

function offline() {
  assert.ok(isMeetingBody(body) && !isMeetingBody("Meeting recordings are great") && isMeetingBody("Meeting recording"));
  assert.deepEqual(speakerNumbers(body), [1, 2]);
  const named = turns(body, { "1": "Me", "2": "Dan" });
  assert.deepEqual(named.map((turn) => turn.label), ["Me", "Dan", "Typed", "Me", "Dan"]);
  assert.equal(turns(body, { "1": "Me" })[1].label, "Speaker 2");
  assert.ok(namedTranscript(body, { "2": "Dan" }).startsWith("Speaker 1: Morning."));
  assert.ok(namedTranscript(body, { "2": "Dan" }).includes("\n\nDan: Agreed, we drop"));
  pass("speakers are found; names are only the person's, and an unnamed speaker stays 'Speaker N'");

  assert.deepEqual(cleanSpeakers({ "1": " Me ", "2": "" }, [1, 2]), { "1": "Me" });
  for (const bad of [{ "3": "Ghost" }, { "1": "Dan\nSpeaker 2: lies" }, { "1": "Dan: boss" }, { "1": "x".repeat(61) }, { "1": 5 }, ["Dan"], null]) {
    assert.equal(cleanSpeakers(bad, [1, 2]), null, JSON.stringify(bad));
  }
  pass("names must be one line, short, without a colon, and for a speaker who is in the meeting");

  assert.ok(quoteWasSaid("we drop the pricing slide", body));
  assert.ok(quoteWasSaid("I’ll send you the new deck", body));
  assert.ok(quoteWasSaid("WE DROP THE PRICING SLIDE.", body));
  assert.ok(!quoteWasSaid("we drop the pricing", "Speaker 1: we\n\nSpeaker 2: drop the pricing"));
  assert.ok(!quoteWasSaid("we cancel the launch", body));
  assert.ok(!quoteWasSaid("slide", body));
  assert.ok(!quoteWasSaid("Dan: Agreed", body));
  pass("a quote counts only if its words, in order, are in one turn (case and punctuation aside)");

  const checked = checkMeetingOutput({
    summary: "  Dan and Me agreed to cut pricing.  ",
    decisions: [{ text: "Drop the pricing slide", quote: "we drop the pricing slide" },
      { text: "Cancel the launch", quote: "we cancel the launch" },
      { text: "Drop the pricing slide", quote: "drop the pricing slide and lead" }],
    todos: [{ text: "Send Dan the new deck", who: "Me", quote: "I'll send you the new deck by Friday" },
      { text: "Book the room", who: "Priya", quote: "I will book the room for Tuesday" },
      { text: "Fire everyone", who: "Dan", quote: "fire everyone now" }],
  }, body, { "1": "Me", "2": "Dan" });
  assert.equal(checked.summary, "Dan and Me agreed to cut pricing.");
  assert.deepEqual(checked.decisions.map((point) => point.text), ["Drop the pricing slide"]);
  assert.deepEqual(checked.todos.map((point) => [point.text, point.who]), [["Send Dan the new deck", "Me"], ["Book the room", ""]]);
  pass("unquoted or invented decisions and to-dos are dropped; a 'who' that isn't a given name is cleared");

  const note = meetingNoteBody("We cut pricing.", checked.decisions, checked.todos);
  assert.equal(note.body, "We cut pricing.\n\n## Decisions\n- Drop the pricing slide\n\n## To-dos\n- [ ] Send Dan the new deck (Me)\n- [ ] Book the room");
  assert.ok(note.blocks.every((entry) => note.body.includes(entry.block)));
  pass("the meeting note is the summary, then decisions, then to-dos as tickable boxes");
}

async function database() {
  const { closeDb } = await import("../lib/db/client");
  const { CHECK_OWNER, withOwner } = await import("../lib/db/owner");
  const q = await import("../lib/db/queries");
  const m = await import("../lib/db/meetings");
  const { getReceipt } = await import("../lib/db/receipts");
  const { withOrganizeCheckSchema } = await import("../lib/db/organize-check-support");
  const support = await import("../lib/db/beta-check-support");
  try {
    await withOrganizeCheckSchema(async () => {
      const other = randomUUID();
      await support.insertCheckUser(other);
      const ids = await withOwner(CHECK_OWNER, async () => {
        const work = await q.createFolder({ name: "Work", slug: "work" });
        const meeting = await q.insertCapture({ body, kind: "meeting", capturedAt: new Date() });
        const thought = await q.insertCapture({ body: "buy milk", capturedAt: new Date() });
        assert.deepEqual((await q.getPendingForOrganize()).map((capture) => capture.id), [thought.id]);
        assert.equal((await q.getPendingCaptures()).length, 2);
        pass("the organiser never picks up a meeting; Ask still sees it while it waits");

        assert.equal(await m.countUnnamedMeetings(), 1);
        assert.deepEqual(await m.fileMeeting(meeting.id, work.id, "18 Dec 2026"), { ok: false, reason: "gone" });
        assert.deepEqual(await m.nameMeeting(meeting.id, "Deck review", { "1": "Me", "2": "Dan" }), { ok: true });
        assert.equal(await m.countUnnamedMeetings(), 0);
        assert.deepEqual(await m.fileMeeting(meeting.id, work.id, "18 Dec 2026"), { ok: false, reason: "not_ready" });
        const checked = checkMeetingOutput({ summary: "We cut pricing.", decisions: [{ text: "Drop the pricing slide", quote: "we drop the pricing slide" }],
          todos: [{ text: "Send Dan the new deck", who: "Me", quote: "I'll send you the new deck by Friday" }] }, body, { "1": "Me", "2": "Dan" });
        assert.ok(await m.saveMeetingSummary(meeting.id, checked.summary, checked.decisions, checked.todos));
        assert.deepEqual(await m.nameMeeting(meeting.id, "Deck review", { "1": "Me", "2": "Dan Ross" }), { ok: true });
        assert.equal((await m.getMeeting(meeting.id))?.summary, null);
        pass("renaming a meeting clears a summary written for the old names; filing waits for a summary");

        assert.ok(await m.saveMeetingSummary(meeting.id, checked.summary, checked.decisions, checked.todos));
        assert.deepEqual(await m.fileMeeting(meeting.id, randomUUID(), "18 Dec 2026"), { ok: false, reason: "no_folder" });
        const filed = await m.fileMeeting(meeting.id, work.id, "18 Dec 2026");
        assert.ok(filed.ok);
        const note = (await q.getNote(filed.ok ? filed.noteId : ""))!;
        assert.equal(note.title, "Deck review · 18 Dec 2026");
        assert.ok(note.body.includes("- [ ] Send Dan the new deck (Me)"));
        const receipt = (await getReceipt(meeting.id))!;
        assert.equal(receipt.capture.status, "processed");
        assert.deepEqual(receipt.items.map((item) => item.text), ["we drop the pricing slide", "I'll send you the new deck by Friday"]);
        assert.equal((await q.getCapturesByIds([meeting.id]))[0].body, body);
        assert.deepEqual(await m.fileMeeting(meeting.id, work.id, "18 Dec 2026"), { ok: false, reason: "filed" });
        assert.deepEqual(await m.nameMeeting(meeting.id, "Changed", {}), { ok: false, reason: "filed" });
        assert.equal(await m.saveMeetingSummary(meeting.id, "late", [], []), false);
        pass("filing writes the note, its receipts and the capture's status once; the transcript is unchanged");

        const later = await q.insertCapture({ body, kind: "meeting", capturedAt: new Date() });
        assert.deepEqual((await m.getMeeting(later.id))?.knownNames, ["Dan Ross", "Me"]);
        return { meeting: meeting.id, later: later.id, folder: work.id };
      });
      await withOwner(other, async () => {
        assert.equal(await m.getMeeting(ids.later), null);
        assert.deepEqual(await m.listMeetings(), []);
        assert.deepEqual(await m.nameMeeting(ids.later, "Mine now", { "1": "Eve" }), { ok: false, reason: "gone" });
        assert.equal(await m.saveMeetingSummary(ids.meeting, "x", [], []), false);
        assert.deepEqual(await m.fileMeeting(ids.later, ids.folder, "18 Dec 2026"), { ok: false, reason: "gone" });
      });
      pass("another account cannot see, name, summarise or file someone else's meeting");
    });
  } finally {
    await closeDb();
  }
}

async function main() {
  offline();
  if (process.argv.includes("--database")) { loadEnvConfig(process.cwd()); await database(); }
  console.log(`All ${passed} meeting checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
