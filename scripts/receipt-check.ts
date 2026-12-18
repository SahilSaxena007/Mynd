// B3: the receipt. Offline: the byte-exact block removal a move relies on. With --database (CI's
// database job): the receipt is written in the organise transaction, lists every item in order, follows
// a Quick Call when it is filed, and a move puts the block in its new place before taking exactly it out
// of the old one. Never another owner's capture. Zero model calls.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { closeDb } from "../lib/db/client";
import { CHECK_OWNER, withOwner } from "../lib/db/owner";
import { createFolder, createNote, getNote, insertCapture, listOpenQuickCalls, resolveQuickCall, updateNoteBody } from "../lib/db/queries";
import { getReceipt, moveCaptureItem } from "../lib/db/receipts";
import { injectOrganizeFailure, withOrganizeCheckSchema } from "../lib/db/organize-check-support";
import { query } from "../lib/db/transaction";
import { resolveCoverage } from "../lib/organizer/coverage";
import { buildRefs } from "../lib/organizer/refs";
import type { Placement } from "../lib/organizer/route-types";
import { applyPlan } from "../lib/organizer/stage3-apply";
import { removeBlockOnce, titleFromItem } from "../lib/receipt/remove-block";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);

function offline() {
  assert.deepEqual(removeBlockOnce("- [ ] eggs\n- [ ] oat milk", "- [ ] oat milk"),
    { newBody: "- [ ] eggs", at: 10, removed: "\n- [ ] oat milk" });
  assert.equal(removeBlockOnce("first\n\nsecond\n\nthird", "second")?.newBody, "first\n\nthird");
  assert.equal(removeBlockOnce("only block", "only block")?.newBody, "");
  assert.equal(removeBlockOnce("lead\nmiddle\ntail", "lead")?.newBody, "middle\ntail");
  assert.equal(removeBlockOnce("a\r\nb\r\nc", "b")?.newBody, "a\r\nc");
  assert.equal(removeBlockOnce("first\n\nsecond", "second")?.newBody, "first");
  assert.equal(removeBlockOnce("a\n\nb\nc", "b")?.newBody, "a\n\nc");
  assert.equal(removeBlockOnce("## Soon\n- [ ] x\n\n## Later", "- [ ] x")?.newBody, "## Soon\n\n## Later");
  pass("a moved block leaves the note with every other byte, in order, and no blank line behind");
  assert.equal(removeBlockOnce("milk\nmilk", "milk"), null);
  assert.equal(removeBlockOnce("buy oat milk today", "oat milk"), null);
  assert.equal(removeBlockOnce("edited by hand", "the original block"), null);
  assert.equal(removeBlockOnce("anything", ""), null);
  pass("nothing is taken when the block is missing, appears twice, or is only part of a line");
  assert.equal(titleFromItem("- [ ] Call Dan about the deck before Friday"), "Call Dan about the deck before…");
  assert.equal(titleFromItem("**Idea**"), "Idea");
  assert.equal(titleFromItem("   "), "Moved item");
  pass("a new note made by a move is titled from the item's first words");
}

const date = new Date("2026-12-17T09:00:00Z");
const sure = (item: string, note: string, markdown: string, section = ""): Placement =>
  ({ item, confidence: "sure", subject: "", section, note, markdown, options: [] });

async function database() {
  const body = "Call Dan about the deck. Buy oat milk. A podcast about memory?";
  const split = [
    { topic: "work", quotes: ["Call Dan about the deck."], unassigned: false },
    { topic: "shopping", quotes: ["Buy oat milk."], unassigned: false },
    { topic: "idea", quotes: ["A podcast about memory?"], unassigned: false },
  ];
  await withOrganizeCheckSchema(async () => {
    const other = randomUUID();
    await query("INSERT INTO users (id) VALUES ($1)", [other]);
    const ids = await withOwner(CHECK_OWNER, async () => {
      const capture = await insertCapture({ body, capturedAt: date });
      const work = await createFolder({ name: "Work", slug: "work" });
      const personal = await createFolder({ name: "Personal", slug: "personal" });
      const ideas = await createFolder({ name: "Ideas", slug: "ideas" });
      const shopping = await createNote({ folderId: personal.id, title: "Shopping", body: "- [ ] eggs" });
      const run = buildRefs([capture], [work, personal, ideas], [shopping], [], [split], "Europe/London");
      const plan = resolveCoverage(run, {
        new_notes: [{ ref: "X1", folder: "work", title: "Dan", summary: "Calls with Dan" }],
        placements: [sure("I1", "X1", "- [ ] Call Dan about the deck."), sure("I2", "N1", "- [ ] Buy oat milk."),
          { ...sure("I3", "", ""), confidence: "unsure", options: [{ label: "Ideas", folder: "ideas", note: "", new_note_title: "", new_folder_name: "" }] }],
      });
      await applyPlan(run, plan);

      const receipt = (await getReceipt(capture.id))!;
      assert.equal(receipt.capture.body, body);
      assert.deepEqual(receipt.items.map((item) => [item.position, item.text]),
        split.map((item, index) => [index + 1, item.quotes.join("\n")]));
      const [dan, milk, idea] = receipt.items;
      assert.ok(dan.destination.kind === "note" && dan.destination.folderName === "Work" && dan.destination.noteTitle === "Dan");
      assert.ok(milk.destination.kind === "note" && milk.destination.noteId === shopping.id);
      assert.equal(idea.destination.kind, "waiting");
      assert.deepEqual(receipt.earlierNotes, []);
      pass("the receipt lists every item of the capture, in order, with where each went or that it waits");

      const [call] = await listOpenQuickCalls();
      assert.deepEqual(await resolveQuickCall(call.id, { action: "file", folderId: ideas.id, newNoteTitle: "Podcast" }), { ok: true });
      const filedIdea = (await getReceipt(capture.id))!.items[2].destination;
      assert.ok(filedIdea.kind === "note" && filedIdea.noteTitle === "Podcast" && filedIdea.folderName === "Ideas");
      pass("a waiting item filed from Quick Calls shows its new place on the receipt");

      const danNote = dan.destination.kind === "note" ? dan.destination.noteId : "";
      const danBefore = (await getNote(danNote))!.body;
      const moved = await moveCaptureItem(milk.id, { noteId: danNote });
      assert.deepEqual(moved, { ok: true, noteId: danNote, removedFromOriginal: true });
      assert.equal((await getNote(shopping.id))!.body, "- [ ] eggs");
      assert.equal((await getNote(danNote))!.body, `${danBefore}\n- [ ] Buy oat milk.`);
      const after = (await getReceipt(capture.id))!.items[1].destination;
      assert.ok(after.kind === "note" && after.noteId === danNote && after.moved);
      assert.equal((await query<{ count: number }>("SELECT count(*)::int AS count FROM note_sources WHERE note_id = $1 AND capture_id = $2",
        [danNote, capture.id])).rows[0].count, 1);
      pass("a move writes the block to the new note and takes exactly it out of the old one, in one go");

      const fresh = await moveCaptureItem(dan.id, { folderId: ideas.id });
      assert.ok(fresh.ok && fresh.removedFromOriginal);
      const made = (await getNote(fresh.ok ? fresh.noteId : ""))!;
      assert.equal(made.title, "Call Dan about the deck.");
      assert.equal(made.body, "- [ ] Call Dan about the deck.");
      assert.equal((await getNote(danNote))!.body, "- [ ] Buy oat milk.");
      pass("a move to a folder makes a new note there, titled from the item");

      const editable = (await getNote(made.id, true))!;
      assert.equal((await updateNoteBody(made.id, "- [x] Called Dan, he liked it", editable.updatedAt)).ok, true);
      const kept = await moveCaptureItem(dan.id, { noteId: danNote });
      assert.ok(kept.ok && !kept.removedFromOriginal);
      assert.equal((await getNote(made.id))!.body, "- [x] Called Dan, he liked it");
      assert.ok((await getNote(danNote))!.body.endsWith("- [ ] Call Dan about the deck."));
      pass("if the person edited the block since, the old note is left as it is; the item is still placed");

      assert.deepEqual(await moveCaptureItem(dan.id, { noteId: danNote }), { ok: false, reason: "same_note" });
      assert.deepEqual(await moveCaptureItem(randomUUID(), { noteId: danNote }), { ok: false, reason: "gone" });
      assert.deepEqual(await moveCaptureItem(milk.id, { noteId: randomUUID() }), { ok: false, reason: "target_gone" });
      assert.deepEqual(await moveCaptureItem(milk.id, { folderId: randomUUID() }), { ok: false, reason: "target_gone" });
      pass("a move to the same note, a missing item or a missing place is refused and writes nothing");

      return { captureId: capture.id, milkId: milk.id, shoppingId: shopping.id };
    });
    const theirNote = await withOwner(other, async () => {
      assert.equal(await getReceipt(ids.captureId), null);
      assert.deepEqual(await moveCaptureItem(ids.milkId, { noteId: ids.shoppingId }), { ok: false, reason: "gone" });
      const theirs = await createFolder({ name: "Theirs", slug: "theirs" });
      return createNote({ folderId: theirs.id, title: "Theirs", body: "" });
    });
    await withOwner(CHECK_OWNER, async () => {
      assert.deepEqual(await moveCaptureItem(ids.milkId, { noteId: theirNote.id }), { ok: false, reason: "target_gone" });
      assert.deepEqual(await moveCaptureItem(ids.milkId, { folderId: theirNote.folderId }), { ok: false, reason: "target_gone" });
    });
    await withOwner(other, async () => assert.equal((await getNote(theirNote.id))!.body, ""));
    pass("another account can neither read the receipt nor move its items, nor be moved into");
  });

  await withOrganizeCheckSchema(async () => {
    await withOwner(CHECK_OWNER, async () => {
      const capture = await insertCapture({ body: "Buy oat milk.", capturedAt: date });
      const personal = await createFolder({ name: "Personal", slug: "personal" });
      const run = buildRefs([capture], [personal], [], [], [[{ topic: "shopping", quotes: ["Buy oat milk."], unassigned: false }]], "Europe/London");
      const plan = resolveCoverage(run, { new_notes: [{ ref: "X1", folder: "personal", title: "Shopping", summary: "To buy" }],
        placements: [sure("I1", "X1", "Buy oat milk.")] });
      await injectOrganizeFailure();
      await assert.rejects(applyPlan(run, plan), /injected organize failure/);
      assert.equal((await query<{ count: number }>("SELECT count(*)::int AS count FROM capture_items")).rows[0].count, 0);
    });
  });
  pass("a failed organise run leaves no receipt rows, like every other write");
}

async function main() {
  offline();
  if (process.argv.includes("--database")) {
    loadEnvConfig(process.cwd());
    try { await database(); } finally { await closeDb(); }
  }
  console.log(`All ${passed} receipt checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
