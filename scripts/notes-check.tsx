// B4: notes you want to open. Offline: the two extra marks render (and stay out of code, "C++" and
// "a == b"), the toolbar's edits round-trip, and "In short" shows only on long notes. With --database
// (CI): the style is stored per note, refused when unknown, never bumps updated_at, and a note's
// origins (captures, linked notes) are only ever its owner's. Zero model calls.
import React from "react";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { loadEnvConfig } from "@next/env";
import { remarkNoteMarks } from "../lib/note-marks";
import { isLongNote, toggleBullets, toggleHeading, wrapSelection } from "../lib/note-format";
import { isNoteStyle, NOTE_STYLES } from "../lib/note-styles";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);
const html = (md: string) => renderToStaticMarkup(<Markdown remarkPlugins={[remarkGfm, remarkNoteMarks]} skipHtml>{md}</Markdown>);

function offline() {
  assert.equal(html("a ++under++ b"), "<p>a <u>under</u> b</p>");
  assert.match(html("==hi=="), /<mark data-color="yellow" style="background:#fff3a3[^"]*">hi<\/mark>/);
  assert.match(html("=={pink}**bold**=="), /<mark data-color="pink"[^>]*><strong>bold<\/strong><\/mark>/);
  assert.match(html("## Plan ==now=="), /<h2>Plan <mark/);
  assert.match(html("- [ ] buy ==milk=="), /<input type="checkbox" disabled=""\/> buy <mark/);
  assert.equal(html("++==both==++").match(/<u><mark/)?.length, 1);
  pass("underline and four highlight colours render, nested with bold, in headings and tasks");
  for (const plain of ["C++ and C++ stay", "a == b == c", "x==y==z", "i++ and ++i", "== alone", "=={purple}no=="]) {
    assert.ok(!/<u>|<mark/.test(html(plain)), plain);
  }
  assert.equal(html("`==code==` stays\n\n```\n++x++ ==y==\n```"), "<p><code>==code==</code> stays</p>\n<pre><code>++x++ ==y==\n</code></pre>");
  assert.equal(html("<u>raw html</u> stays text"), "<p>raw html stays text</p>");
  pass("code, C++, comparisons, unknown colours and raw HTML never become marks");

  const text = "Buy oat milk today";
  let edit = wrapSelection({ text, start: 4, end: 12 }, "**");
  assert.deepEqual(edit, { text: "Buy **oat milk** today", start: 6, end: 14 });
  assert.deepEqual(wrapSelection(edit, "**"), { text, start: 4, end: 12 });
  edit = wrapSelection({ text, start: 3, end: 13 }, "=={green}", "==");
  assert.equal(edit.text, "Buy =={green}oat milk== today");
  assert.equal(wrapSelection({ text: edit.text, start: 4, end: 24 }, "=={green}", "==").text, text);
  pass("bold, underline and highlight wrap the words (not the spaces) and a second tap takes them off");

  const lines = "one\ntwo\n\nthree";
  const bullets = toggleBullets({ text: lines, start: 0, end: lines.length });
  assert.equal(bullets.text, "- one\n- two\n\n- three");
  assert.equal(toggleBullets(bullets).text, lines);
  assert.equal(toggleBullets({ text: "- [ ] task\nplain", start: 0, end: 16 }).text, "- [ ] task\n- plain");
  const heading = toggleHeading({ text: "intro\nTitle here\nmore", start: 8, end: 8 });
  assert.equal(heading.text, "intro\n## Title here\nmore");
  assert.equal(toggleHeading(heading).text, "intro\nTitle here\nmore");
  assert.equal(toggleHeading({ text: "### Deep", start: 0, end: 0 }).text, "Deep");
  pass("heading and bullet buttons work on whole lines and toggle back");

  assert.equal(isLongNote("word ".repeat(249)), false);
  assert.equal(isLongNote("word ".repeat(250)), true);
  assert.equal(isLongNote("== ** ++ -- ".repeat(300)), false);
  pass("\"In short\" shows only on notes of 250 words or more");

  assert.deepEqual(Object.values(NOTE_STYLES).map((style) => style.label), ["Clean", "Classic", "Bold display", "Typewriter", "Handwritten"]);
  assert.ok(isNoteStyle("typewriter") && !isNoteStyle("comic") && !isNoteStyle("toString") && !isNoteStyle(null));
  pass("exactly the five writing styles, and nothing else is accepted");
}

async function database() {
  const { closeDb } = await import("../lib/db/client");
  const { CHECK_OWNER, withOwner } = await import("../lib/db/owner");
  const q = await import("../lib/db/queries");
  const { withOrganizeCheckSchema } = await import("../lib/db/organize-check-support");
  const { query } = await import("../lib/db/transaction");
  try {
    await withOrganizeCheckSchema(async () => {
      const other = randomUUID();
      await query("INSERT INTO users (id) VALUES ($1)", [other]);
      const ids = await withOwner(CHECK_OWNER, async () => {
        const folder = await q.createFolder({ name: "Work", slug: "work" });
        const ideas = await q.createFolder({ name: "Ideas", slug: "ideas" });
        const note = await q.createNote({ folderId: folder.id, title: "Dan", body: "- [ ] call Dan" });
        const sibling = await q.createNote({ folderId: ideas.id, title: "Podcast", body: "podcast mode" });
        const capture = await q.insertCapture({ body: "Call Dan. Podcast mode?", capturedAt: new Date() });
        await q.linkNoteToCapture(note.id, capture.id);
        await q.linkNoteToCapture(sibling.id, capture.id);
        const before = (await q.getNote(note.id, true))!;
        assert.equal(before.style, "clean");
        const styled = (await q.updateNoteStyle(note.id, "handwritten"))!;
        assert.equal(styled.style, "handwritten");
        assert.equal(styled.updatedAt, before.updatedAt);
        assert.equal((await q.updateNoteBody(note.id, "- [x] call Dan", before.updatedAt)).ok, true);
        await assert.rejects(query("UPDATE notes SET style = 'comic' WHERE id = $1", [note.id]), /notes_style_known/);
        const origins = await q.getNoteOrigins(note.id);
        assert.deepEqual(origins.captures.map((c) => c.id), [capture.id]);
        assert.deepEqual(origins.related, [{ id: sibling.id, title: "Podcast", folderName: "Ideas" }]);
        return { note: note.id };
      });
      pass("a note's style is stored, survives a text edit, never bumps updated_at, and the database refuses others");
      pass("a note shows the captures it came from and the other notes those captures fed");
      await withOwner(other, async () => {
        assert.equal(await q.updateNoteStyle(ids.note, "classic"), null);
        assert.deepEqual(await q.getNoteOrigins(ids.note), { captures: [], related: [] });
      });
      await withOwner(CHECK_OWNER, async () => assert.equal((await q.getNote(ids.note, true))!.style, "handwritten"));
      pass("another account can neither restyle a note nor see what it came from");
    });
  } finally {
    await closeDb();
  }
}

async function main() {
  offline();
  if (process.argv.includes("--database")) { loadEnvConfig(process.cwd()); await database(); }
  console.log(`All ${passed} note checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
