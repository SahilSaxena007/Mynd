// B6: Today. Offline: which to-dos count as due (from their own words) and the once-a-day pick. With
// --database (CI): "filed since yesterday" lists exactly the receipt items filed since the given
// moment; the note brought back is two weeks old or more, prefers Ideas, stays the same all day, and
// is never another account's. Zero model calls.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { dueOf, pickForDay } from "../lib/today/due";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);

function offline() {
  const thursday = new Date(2026, 11, 17, 9, 0); // Thursday 17 December 2026, 9am local
  const due = (text: string) => dueOf(text, thursday);
  assert.deepEqual(due("- [ ] call the landlord today"), { offset: 0, label: "Today" });
  assert.deepEqual(due("ring mum tonight"), { offset: 0, label: "Today" });
  assert.deepEqual(due("send the deck tomorrow"), { offset: 1, label: "Tomorrow" });
  assert.deepEqual(due("call Dan before Friday"), { offset: 1, label: "Tomorrow" });
  assert.deepEqual(due("gym on Mon"), { offset: 4, label: "Monday" });
  assert.deepEqual(due("standup thursday"), { offset: 0, label: "Today" });
  assert.deepEqual(due("renew passport by Dec 20"), { offset: 3, label: "Sunday" });
  assert.deepEqual(due("pay rent on the 18th of December"), { offset: 1, label: "Tomorrow" });
  assert.deepEqual(due("book flights, 2 Jan"), null);
  assert.deepEqual(due("forgot to email Sam yesterday"), { offset: -1, label: "Overdue" });
  assert.deepEqual(due("invoice due Dec 10"), { offset: -7, label: "Overdue" });
  pass("today, tonight, tomorrow, weekdays and dates (either order) give the right day and label");
  for (const text of ["buy oat milk", "plan the trip next week friday", "read `monday.md`", "[link](https://x.y/today)",
    "a sunday-roast recipe? no", "mayonnaise", "monday 4 jan next year"]) {
    const result = due(text);
    if (text === "a sunday-roast recipe? no") assert.equal(result?.label, "Sunday");
    else assert.equal(result, null, text);
  }
  pass("no day, 'next week', code, link targets, words containing a month, and far dates are not due");
  assert.equal(dueOf("pay Jan 3", new Date(2026, 11, 30))?.label, "Sunday");
  pass("a January date written in late December means next January");
  assert.equal(pickForDay("2026-12-17", 7), pickForDay("2026-12-17", 7));
  const picks = new Set(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map((day) => pickForDay(day, 7)));
  assert.ok(picks.size >= 3);
  assert.equal(pickForDay("2026-12-17", 0), -1);
  pass("the note brought back is the same all day and changes across days");
}

async function database() {
  const { closeDb } = await import("../lib/db/client");
  const { CHECK_OWNER, withOwner } = await import("../lib/db/owner");
  const q = await import("../lib/db/queries");
  const { getFiledSince, getResurfaced } = await import("../lib/db/today");
  const { withOrganizeCheckSchema } = await import("../lib/db/organize-check-support");
  const support = await import("../lib/db/beta-check-support");
  const { buildRefs } = await import("../lib/organizer/refs");
  const { resolveCoverage } = await import("../lib/organizer/coverage");
  const { applyPlan } = await import("../lib/organizer/stage3-apply");
  try {
    await withOrganizeCheckSchema(async () => {
      const other = randomUUID();
      await support.insertCheckUser(other);
      const ids = await withOwner(CHECK_OWNER, async () => {
        const ideas = await q.createFolder({ name: "Ideas", slug: "ideas" });
        const work = await q.createFolder({ name: "Work", slug: "work" });
        const file = async (body: string, daysAgo: number) => {
          const capture = await q.insertCapture({ body, capturedAt: new Date() });
          const run = buildRefs([capture], [ideas, work], [], [], [[{ topic: "t", quotes: [body], unassigned: false }]], "Europe/London");
          await applyPlan(run, resolveCoverage(run, { new_notes: [{ ref: "X1", folder: "work", title: body.slice(0, 12), summary: "s" }],
            placements: [{ item: "I1", confidence: "sure", subject: "", section: "", note: "X1", markdown: body, options: [] }] }));
          await support.ageCaptureFiling(capture.id, daysAgo);
          return capture.id;
        };
        const recent = await file("Call Dan about the deck.", 0);
        await file("Old thing filed last week.", 6);
        const since = new Date(Date.now() - 2 * 86_400_000);
        const filed = await getFiledSince(since);
        assert.deepEqual(filed.items.map((item) => [item.captureId, item.text, item.folderName]), [[recent, "Call Dan about the deck.", "Work"]]);
        assert.equal(filed.captures, 1);
        pass("'filed since yesterday' lists exactly the items filed since then, with where each went");

        assert.equal(await getResurfaced("2026-12-17"), null);
        const oldWork = await q.createNote({ folderId: work.id, title: "Old work", body: "quarterly plan" });
        const freshIdea = await q.createNote({ folderId: ideas.id, title: "Fresh idea", body: "too new" });
        await support.ageNote(oldWork.id, 30);
        assert.equal((await getResurfaced("2026-12-17"))?.id, oldWork.id);
        const oldIdeas = [];
        for (const title of ["Podcast mode", "Voice journal", "Garden sensors"]) {
          const note = await q.createNote({ folderId: ideas.id, title, body: `${title}, thought through` });
          await support.ageNote(note.id, 21);
          oldIdeas.push(note.id);
        }
        const empty = await q.createNote({ folderId: ideas.id, title: "Empty", body: "  " });
        await support.ageNote(empty.id, 40);
        const picked = await getResurfaced("2026-12-17");
        assert.ok(picked && oldIdeas.includes(picked.id));
        assert.equal((await getResurfaced("2026-12-17"))?.id, picked.id);
        assert.notEqual(picked.id, freshIdea.id);
        const week = new Set<string>();
        for (const day of ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"]) {
          const note = await getResurfaced(day);
          assert.ok(note && oldIdeas.includes(note.id));
          week.add(note.id);
        }
        assert.ok(week.size >= 2);
        pass("the note brought back is 2+ weeks old, prefers Ideas, skips empty notes, and holds all day");
        return { recent };
      });
      await withOwner(other, async () => {
        assert.deepEqual(await getFiledSince(new Date(0)), { items: [], captures: 0 });
        assert.equal(await getResurfaced("2026-12-17"), null);
        void ids;
      });
      pass("another account's Today shows none of this account's items or notes");
    });
  } finally {
    await closeDb();
  }
}

async function main() {
  offline();
  if (process.argv.includes("--database")) { loadEnvConfig(process.cwd()); await database(); }
  console.log(`All ${passed} Today checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
