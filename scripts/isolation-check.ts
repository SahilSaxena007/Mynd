import assert from "node:assert/strict";
import { loadEnvConfig } from "@next/env";
import { closeDb } from "../lib/db/client";
import { withOrganizeCheckSchema } from "../lib/db/organize-check-support";
import { withOwner } from "../lib/db/owner";
import * as db from "../lib/db/queries";
import { query } from "../lib/db/transaction";
import { createSession, createTestUser, findOrCreateGoogleUser, findSessionUser, getLegacyOwner, revokeSession } from "../lib/db/users";
import { authenticate } from "../lib/auth";
import { runOrganize } from "../lib/organizer";
import { completeSplit } from "../lib/organizer/split-coverage";

type Stages = NonNullable<Parameters<typeof runOrganize>[1]>;
const usage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0, thinkingTokens: 0 };
const model = "claude-haiku-4-5";
const stages: Stages = {
  splitCapture: async (capture) => ({ model, usage, data: completeSplit(capture.body, [{ topic: "t", quotes: [capture.body] }]) }),
  routeItems: async (refs) => ({ model, usage, data: {
    new_notes: [{ ref: "X1", folder: "personal", title: "filed", summary: "s" }],
    placements: [{ item: refs.items[0].ref, note: "X1", markdown: refs.items[0].text, confidence: "sure", subject: "", section: "", options: [] }],
  } }),
};

// B1 / S8-1 verification 1, against a real Postgres in an isolated, dropped schema: two users each
// see only their own rows, and every way of reaching the other's rows by id is refused. Needs
// DATABASE_URL; CI runs it against a throwaway Postgres service.
let passed = 0;
const pass = (label: string) => console.log(`PASS ${++passed}: ${label}`);

async function vaultOf(label: string) {
  const folder = (await db.listFolders()).find((entry) => entry.slug === "ideas")!;
  const capture = await db.insertCapture({ body: `${label} capture`, capturedAt: new Date() });
  const note = await db.createNote({ folderId: folder.id, title: `${label} note`, body: `${label} body` });
  await db.linkNoteToCapture(note.id, capture.id);
  const call = await db.insertQuickCall({ captureId: capture.id, topic: `${label} topic`, itemText: `${label} item`,
    subject: "", reason: "unsure", options: [] });
  const rule = await db.createRule({ kind: "routing", instruction: `${label} rule` });
  await db.insertAsk({ question: `${label}?`, answer: "a", answered: true, citations: [], inputTokens: 1, outputTokens: 1, costUsd: 0 });
  await db.insertOrganizeRun({ trigger: "manual", status: "ok", startedAt: new Date(), capturesProcessed: 0, itemsFiled: 0,
    itemsQueued: 0, notesCreated: 0, notesAppended: 0, contentFallbacks: 0, costUsd: 0, failedCaptureId: null, error: null });
  const updatedAt = (await db.getNote(note.id, true))!.updatedAt;
  return { folder, capture, note, call, rule, updatedAt };
}

async function everythingVisible() {
  const [folders, notes, editable, captures, pending, calls, rules, asks, run, vault, summaries] = await Promise.all([
    db.listFolders(), db.getNotesWithBodies(), db.getEditableNotes(), db.listCaptures(), db.getPendingCaptures(),
    db.listOpenQuickCalls(), db.listActiveRules(), db.listAsks(), db.getLastOrganizeRun(), db.getVault(), db.getNoteSummaries()]);
  return JSON.stringify({ folders, notes, editable, captures, pending, calls, rules, asks, run, vault, summaries });
}

async function main() {
  loadEnvConfig(process.cwd());
  try {
    await withOrganizeCheckSchema(async () => {
      const a = await createTestUser("A");
      const b = await createTestUser("B");
      const va = await withOwner(a.id, () => vaultOf("alpha"));
      const vb = await withOwner(b.id, () => vaultOf("bravo"));
      assert.equal((await withOwner(a.id, () => db.listFolders())).length, 7);
      pass("each new account is born with its own seven starter folders");

      for (const [user, mine, theirs] of [[a, "alpha", "bravo"], [b, "bravo", "alpha"]] as const) {
        const seen = await withOwner(user.id, everythingVisible);
        assert.ok(seen.includes(mine));
        assert.ok(!seen.includes(theirs), `${mine} can see ${theirs}`);
        assert.equal(await withOwner(user.id, () => db.countOpenQuickCalls()), 1);
      }
      pass("every list and read in lib/db shows each user only their own rows");

      await withOwner(a.id, async () => {
        assert.equal(await db.getNote(vb.note.id), null);
        assert.equal(await db.getNote(vb.note.id, true), null);
        assert.deepEqual(await db.updateNoteBody(vb.note.id, "hijack", vb.updatedAt), { ok: false, reason: "missing" });
        await assert.rejects(db.appendToNote(vb.note.id, "hijack"), /Note not found/);
        await assert.rejects(db.insertIntoNote(vb.note.id, "", "hijack"), /Note not found/);
        assert.deepEqual(await db.resolveQuickCall(vb.call.id, { action: "dismiss" }), { ok: false, reason: "gone" });
        assert.equal(await db.setRuleActive(vb.rule.id, false), false);
        await assert.rejects(db.skipCaptures([vb.capture.id]), /not pending/);
        assert.equal(await db.markCaptureFailed(vb.capture.id), false);
        await assert.rejects(db.markCaptureProcessed(vb.capture.id), /not found/);
        assert.deepEqual(await db.getCapturesByIds([vb.capture.id]), []);
        assert.equal(await db.getFolderBySlug("ideas").then((folder) => folder?.id), va.folder.id);
        await assert.rejects(db.createNote({ folderId: vb.folder.id, title: "x", body: "x" }), /notes_folder_same_owner/);
        await assert.rejects(db.linkNoteToCapture(va.note.id, vb.capture.id), /not found/);
        await assert.rejects(db.insertQuickCall({ captureId: vb.capture.id, topic: "x", itemText: "x", subject: "",
          reason: "unsure", options: [] }), /Capture not found/);
        // A Quick Call filed into the other user's note or folder is refused.
        const own = await db.insertQuickCall({ captureId: va.capture.id, topic: "x", itemText: "x", subject: "", reason: "unsure", options: [] });
        await assert.rejects(db.resolveQuickCall(own.id, { action: "file", noteId: vb.note.id }), (e) => e instanceof Response && e.status === 400);
        await assert.rejects(db.resolveQuickCall(own.id, { action: "file", folderId: vb.folder.id, newNoteTitle: "x" }), (e) => e instanceof Response && e.status === 400);
      });
      const bAfter = await withOwner(b.id, everythingVisible);
      assert.ok(!bAfter.includes("hijack"));
      assert.equal((await withOwner(b.id, () => db.getNote(vb.note.id)))!.body, "bravo body");
      assert.equal(await withOwner(b.id, () => db.countOpenQuickCalls()), 1);
      pass("every write by id is refused on the other user's notes, captures, Quick Calls, rules and folders");

      const token = await createSession(a.id);
      assert.equal((await findSessionUser(token))?.id, a.id);
      const asA = await authenticate(new Request("http://x", { headers: { Authorization: `Bearer ${token}` } }));
      assert.equal(asA?.id, a.id);
      assert.equal(await authenticate(new Request("http://x", { headers: { Authorization: `Bearer ${token}x` } })), null);
      assert.ok(await revokeSession(token));
      assert.equal(await findSessionUser(token), null);
      const rows = (await query<{ token_hash: string }>("SELECT token_hash FROM sessions")).rows;
      assert.ok(rows.every((row) => !row.token_hash.includes(token)) && rows.length === 1);
      pass("sessions resolve to their user, are stored only as hashes, and stop working once signed out");

      const legacy = await getLegacyOwner();
      const google = { sub: "google-sub-1", email: "Owner@Example.com", name: "Owner" };
      const stranger = await findOrCreateGoogleUser({ ...google, sub: "google-sub-2", email: "someone@example.com" }, "owner@example.com");
      assert.notEqual(stranger.id, legacy.id);
      assert.equal(stranger.legacyOwner, false);
      // The owner signed in before OWNER_EMAIL was set: a separate account was made for them.
      const early = await findOrCreateGoogleUser(google, "");
      assert.notEqual(early.id, legacy.id);
      const earlyToken = await createSession(early.id);
      const owner = await findOrCreateGoogleUser(google, "owner@example.com");
      assert.equal(owner.id, legacy.id);
      assert.equal(await findSessionUser(earlyToken), null);
      assert.equal((await findOrCreateGoogleUser(google, "owner@example.com")).id, legacy.id);
      const late = await findOrCreateGoogleUser({ ...google, sub: "google-sub-3" }, "owner@example.com");
      assert.notEqual(late.id, legacy.id);
      pass("only OWNER_EMAIL claims the existing vault, once, even after an early sign-in made it a separate account (whose sessions end); any other Google account gets a new one");

      // S8-1 verification 4: the cron runs users one at a time; one failing leaves the other written.
      Object.assign(process.env, { ORGANIZE_MODEL: model, ROUTE_MODEL: model, ROUTE_THINKING_BUDGET: "2048", USER_TIMEZONE: "Europe/London" });
      const failing = await createTestUser("failing");
      const fine = await createTestUser("fine");
      await withOwner(failing.id, () => db.insertCapture({ body: "failing user's thought", capturedAt: new Date() }));
      await withOwner(fine.id, () => db.insertCapture({ body: "fine user's thought", capturedAt: new Date() }));
      await assert.rejects(withOwner(failing.id, () => runOrganize({ trigger: "cron" },
        { ...stages, routeItems: async () => { throw new Error("route down"); } })), /route failed/);
      await withOwner(fine.id, () => runOrganize({ trigger: "cron" }, stages));
      const fineNotes = await withOwner(fine.id, () => db.getNotesWithBodies());
      assert.deepEqual(fineNotes.map((note) => note.body.includes("fine user's thought")), [true]);
      assert.equal((await withOwner(fine.id, () => db.getPendingCaptures())).length, 0);
      assert.equal((await withOwner(failing.id, () => db.getPendingCaptures())).length, 1);
      assert.deepEqual(await withOwner(failing.id, () => db.getNotesWithBodies()), []);
      assert.equal((await withOwner(failing.id, () => db.getLastOrganizeRun()))?.status, "failed");
      assert.equal((await withOwner(fine.id, () => db.getLastOrganizeRun()))?.status, "ok");
      pass("one user's organise failing leaves another's run fully written, each with its own run record");
    });
    console.log(`${passed}/${passed} isolation checks passed against a real Postgres; schema removed.`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
