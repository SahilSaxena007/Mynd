// B10: Spaces. Offline: what a person may change about a space (name, colour) and what is refused.
// --database (CI): renaming or recolouring changes only that space, keeps its slug, rule and notes,
// and one account can never change another account's space.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { parseFolderLook, SPACE_COLORS } from "../lib/spaces";
import { folderColor, orderSpaces, spaceBlurb } from "../components/folder-colors";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);

function offline() {
  assert.deepEqual(parseFolderLook({ name: "  Post ideas " }), { name: "Post ideas" });
  assert.deepEqual(parseFolderLook({ color: "#5b3fc4" }), { color: "#5B3FC4" });
  assert.deepEqual(parseFolderLook({ name: "People", color: SPACE_COLORS[1] }), { name: "People", color: SPACE_COLORS[1] });
  for (const bad of [null, [], {}, { name: "" }, { name: "   " }, { name: "x".repeat(41) }, { name: "a\nb" }, { name: 3 },
    { color: "#123456" }, { color: "red" }, { name: "Ok", slug: "other" }, { name: "Ok", description: "new rule" }, { name: "Ok", owner_id: "x" }]) {
    assert.equal(typeof parseFolderLook(bad), "string", JSON.stringify(bad));
  }
  pass("only a name (1-40 characters, one line) and a Look A colour can change; slug, rule and owner are refused");

  assert.equal(folderColor({ slug: "work", color: "#6686ac" }), "#2F6FD6");
  assert.equal(folderColor({ slug: "work", color: "#b4541a" }), "#B4541A");
  assert.ok((SPACE_COLORS as readonly string[]).includes(folderColor({ slug: "something-new", color: null })));
  assert.equal(spaceBlurb("Hooks and drafts. GROUPING: one note per idea."), "Hooks and drafts");
  const counts = new Map([["a", 1], ["b", 9], ["i", 50]]);
  assert.deepEqual(orderSpaces([{ id: "i", slug: "inbox", name: "Inbox" }, { id: "a", slug: "a", name: "A" }, { id: "b", slug: "b", name: "B" }], counts)
    .map((folder) => folder.id), ["b", "a", "i"]);
  pass("spaces wear Look A colours (a chosen one is kept), show the human part of their rule, biggest first, Inbox last");
}

async function database() {
  const { closeDb } = await import("../lib/db/client");
  const { CHECK_OWNER, withOwner } = await import("../lib/db/owner");
  const q = await import("../lib/db/queries");
  const { withOrganizeCheckSchema } = await import("../lib/db/organize-check-support");
  const support = await import("../lib/db/beta-check-support");
  try {
    await withOrganizeCheckSchema(async () => {
      const other = randomUUID();
      await support.insertCheckUser(other);
      const mine = await withOwner(CHECK_OWNER, async () => {
        const ideas = await q.createFolder({ name: "Ideas", slug: "ideas", description: "Ideas. GROUPING: one per idea." });
        const work = await q.createFolder({ name: "Work", slug: "work" });
        const note = await q.createNote({ folderId: ideas.id, title: "Why voice notes die", body: "hook" });
        const renamed = await q.updateFolderLook(ideas.id, { name: "Post ideas", color: "#5B3FC4" });
        assert.equal(renamed?.name, "Post ideas");
        assert.equal(renamed?.color, "#5B3FC4");
        assert.equal(renamed?.slug, "ideas");
        assert.equal(renamed?.description, "Ideas. GROUPING: one per idea.");
        const recoloured = await q.updateFolderLook(ideas.id, { color: "#1F7A4D" });
        assert.equal(recoloured?.name, "Post ideas");
        const vault = await q.getVault();
        assert.equal(vault.notes.find((entry) => entry.id === note.id)?.folderId, ideas.id);
        assert.equal(vault.folders.find((entry) => entry.id === work.id)?.name, "Work");
        return ideas.id;
      });
      pass("a rename keeps the space's link, filing rule and notes, and changes no other space");

      await withOwner(other, async () => {
        assert.equal(await q.updateFolderLook(mine, { name: "Taken over" }), null);
        assert.equal((await q.listFolders()).length, 0);
      });
      await withOwner(CHECK_OWNER, async () => {
        assert.equal((await q.listFolders()).find((entry) => entry.id === mine)?.name, "Post ideas");
      });
      pass("another account cannot rename or recolour your space, nor see it");
    });
  } finally {
    await closeDb();
  }
}

async function main() {
  offline();
  if (process.argv.includes("--database")) { loadEnvConfig(process.cwd()); await database(); }
  console.log(`All ${passed} spaces checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
