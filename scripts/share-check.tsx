// B8: share a YouTube link into Mynd. Offline: the video is read from every form of YouTube link and
// nothing else; the title comes from YouTube or the capture still saves; a shared link is one item,
// split without a model; a written note keeps the link verbatim or the original words are filed; a
// bare link shows its thumbnail; the web app is a share target. With --database (CI): the same video
// shared twice saves once, per owner; a real organise run files the link whole with its thumbnail.
import React from "react";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { loadEnvConfig } from "@next/env";
import NoteBody from "../components/NoteBody";
import { CaptureVideo } from "../components/VideoCard";
import manifest from "../app/manifest";
import { fetchVideoInfo, linkCaptureBody, readShare, thumbnailUrl, youTubeId } from "../lib/links/youtube";
import { splitCapture } from "../lib/organizer/stage1-split";
import { hasDroppedContent, hasDroppedLink } from "../lib/organizer/content-coverage";
import type { Capture } from "../lib/db/types";

let passed = 0;
const pass = (message: string) => console.log(`${++passed}. PASS: ${message}`);
const ID = "dQw4w9WgXcQ";
type Fetch = typeof fetch;

async function offline() {
  for (const link of [`https://www.youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}?si=AbCdEf`, `https://m.youtube.com/watch?v=${ID}&t=42s`,
    `https://youtube.com/shorts/${ID}?feature=share`, `https://music.youtube.com/watch?v=${ID}&list=x`, `https://www.youtube.com/live/${ID}`,
    `http://www.youtube.com/embed/${ID}`]) assert.equal(youTubeId(link), ID, link);
  for (const link of [`https://youtube.com.evil.example/watch?v=${ID}`, `https://notyoutube.com/watch?v=${ID}`, `javascript:alert(1)//youtu.be/${ID}`,
    "https://www.youtube.com/watch?v=short", `ftp://youtu.be/${ID}`, `https://www.youtube.com/@channel`, "not a link"]) assert.equal(youTubeId(link), null, link);
  pass("the video is read from every form of YouTube link (watch, youtu.be, Shorts, mobile, Music, live) and from nothing else");

  assert.deepEqual(readShare(`https://youtu.be/${ID}?si=xyz`), { id: ID, extra: "" });
  assert.deepEqual(readShare(`Watch this later (https://youtu.be/${ID}).`), { id: ID, extra: "Watch this later." });
  assert.deepEqual(readShare(`see https://example.com/a and https://www.youtube.com/watch?v=${ID}`)!.id, ID);
  assert.equal(readShare("https://example.com/video"), null);
  pass("a share's first YouTube link is taken; the person's own words around it are kept");

  assert.equal(linkCaptureBody(ID, { title: "Never Gonna", channel: "Rick" }, ""), `YouTube: Never Gonna (Rick)\nhttps://www.youtube.com/watch?v=${ID}`);
  assert.equal(linkCaptureBody(ID, { title: "Never Gonna", channel: "Rick" }, "never gonna"), `YouTube: Never Gonna (Rick)\nhttps://www.youtube.com/watch?v=${ID}`);
  assert.equal(linkCaptureBody(ID, null, "for the talk"), `for the talk\nYouTube video\nhttps://www.youtube.com/watch?v=${ID}`);
  const realFetch: Fetch = globalThis.fetch;
  try {
    let asked = "";
    globalThis.fetch = (async (input: string | URL | Request) => { asked = String(input);
      return Response.json({ title: `  A   title ${"x".repeat(300)}`, author_name: "Chan" }); }) as Fetch;
    const info = await fetchVideoInfo(ID);
    assert.ok(asked.startsWith("https://www.youtube.com/oembed?") && asked.includes(encodeURIComponent(`watch?v=${ID}`)));
    assert.equal(info!.title.length, 200);
    assert.ok(info!.title.startsWith("A title x"));
    globalThis.fetch = (async () => new Response("", { status: 404 })) as Fetch;
    assert.equal(await fetchVideoInfo(ID), null);
    globalThis.fetch = (async () => { throw new Error("offline"); }) as Fetch;
    assert.equal(await fetchVideoInfo(ID), null);
  } finally { globalThis.fetch = realFetch; }
  pass("the title and channel come from YouTube, trimmed; if YouTube doesn't answer, the link is still saved");

  const provider = process.env.MODEL_PROVIDER;
  process.env.MODEL_PROVIDER = "none-in-this-check";
  const body = linkCaptureBody(ID, { title: "How to think. Clearly? Yes!", channel: "Talks" }, "Watch before Monday. Really.");
  const capture: Capture = { id: randomUUID(), body, kind: "link", capturedAt: new Date(), device: null, status: "pending", processedAt: null, createdAt: new Date() };
  const split = await splitCapture(capture);
  process.env.MODEL_PROVIDER = provider;
  assert.equal(split.model, "none");
  assert.equal(split.data.items.length, 1);
  assert.equal(split.data.items[0].quotes.join("\n"), body);
  assert.equal(split.data.items[0].topic.toLowerCase(), "how to think. clearly? yes! (talks)");
  pass("a shared link is one item, split without a model call (sentences in its title don't split it)");

  const item = `YouTube: Talk (Chan)\nhttps://www.youtube.com/watch?v=${ID}`;
  assert.equal(hasDroppedContent(item, "Talk (Chan): a good talk about youtube"), true);
  assert.equal(hasDroppedContent(item, `- [Talk](https://www.youtube.com/watch?v=${ID}) by Chan`), false);
  assert.equal(hasDroppedLink(item, "- Talk by Chan", `Watched: https://www.youtube.com/watch?v=${ID}`), false);
  assert.equal(hasDroppedContent("see https://example.com/a?b=1 for the talk", "see https://example.com/a for the talk"), true);
  pass("a note written from a capture keeps every link character for character, or the original words are filed instead");

  const note = renderToStaticMarkup(<NoteBody body={`- Talk (Chan)\n\nhttps://www.youtube.com/watch?v=${ID}\n\n[named](https://youtu.be/${ID})\n\nhttps://example.com/x`} />);
  assert.equal(note.split(thumbnailUrl(ID)).length - 1, 1);
  assert.match(note, /<img[^>]*referrerPolicy="no-referrer"|<img[^>]*referrerpolicy="no-referrer"/i);
  assert.match(note, />named<\/a>/);
  assert.match(note, /href="https:\/\/example.com\/x"/);
  const card = renderToStaticMarkup(<CaptureVideo body={`YouTube: Talk (Chan)\nhttps://youtu.be/${ID}`} />);
  assert.ok(card.includes(thumbnailUrl(ID)) && card.includes("Thumbnail: Talk (Chan)"));
  assert.equal(renderToStaticMarkup(<CaptureVideo body="buy milk https://example.com" />), "");
  pass("a bare YouTube link shows its thumbnail (from the link's own id, no referrer); named and other links stay links");

  const target = manifest().share_target as { action: string; method: string; params: Record<string, string> };
  assert.deepEqual(target, { action: "/share", method: "GET", params: { title: "title", text: "text", url: "url" } });
  pass("the installed web app is a share target: Android's Share menu opens /share");
}

async function database() {
  const { closeDb } = await import("../lib/db/client");
  const { CHECK_OWNER, withOwner } = await import("../lib/db/owner");
  const q = await import("../lib/db/queries");
  const { saveSharedLink } = await import("../lib/db/links");
  const { runOrganize } = await import("../lib/organizer");
  const { withOrganizeCheckSchema } = await import("../lib/db/organize-check-support");
  const support = await import("../lib/db/beta-check-support");
  const { getReceipt } = await import("../lib/db/receipts");
  const url = `https://www.youtube.com/watch?v=${ID}`;
  const body = linkCaptureBody(ID, { title: "Talk", channel: "Chan" }, "");
  const settings = ["ORGANIZE_MODEL", "ROUTE_MODEL", "ROUTE_THINKING_BUDGET", "USER_TIMEZONE"] as const;
  const previous = settings.map((key) => process.env[key]);
  Object.assign(process.env, { ORGANIZE_MODEL: "claude-haiku-4-5", ROUTE_MODEL: "claude-haiku-4-5", ROUTE_THINKING_BUDGET: "2048", USER_TIMEZONE: "Europe/London" });
  try {
    await withOrganizeCheckSchema(async () => {
      const other = randomUUID();
      await support.insertCheckUser(other);
      const first = await withOwner(CHECK_OWNER, async () => {
        const saved = await saveSharedLink(url, body, "phone");
        assert.deepEqual(await saveSharedLink(url, body, "phone"), { id: saved.id, repeated: true });
        const otherVideo = linkCaptureBody("aaaaaaaaaaa", null, "");
        const both = await Promise.all([saveSharedLink("https://www.youtube.com/watch?v=aaaaaaaaaaa", otherVideo, undefined),
          saveSharedLink("https://www.youtube.com/watch?v=aaaaaaaaaaa", otherVideo, undefined)]);
        assert.equal(both[0].id, both[1].id);
        assert.equal((await q.getPendingForOrganize()).length, 2);
        return saved.id;
      });
      await withOwner(other, async () => {
        const theirs = await saveSharedLink(url, body, "phone");
        assert.equal(theirs.repeated, false);
        assert.notEqual(theirs.id, first);
      });
      pass("the same video shared twice (or at the same moment) saves once; another account's share is its own");

      await withOwner(CHECK_OWNER, async () => {
        await q.skipCaptures((await q.getPendingForOrganize()).filter((capture) => capture.id !== first).map((capture) => capture.id));
        const folder = await q.createFolder({ slug: "watch", name: "To watch" });
        let splitCalls = 0;
        await runOrganize({ trigger: "cron" }, {
          splitCapture: async (capture) => { splitCalls++; return splitCapture(capture); },
          // The router writes a summary that drops the link: code must file the original words.
          routeItems: async (refs) => ({ model: "claude-haiku-4-5", usage: { inputTokens: 0, outputTokens: 0, cachedTokens: 0, thinkingTokens: 0 }, data: {
            new_notes: [{ ref: "X1", folder: "watch", title: "To watch", summary: "videos" }],
            placements: refs.items.map((entry) => ({ item: entry.ref, note: "X1", markdown: "- Talk by Chan, worth watching",
              confidence: "sure" as const, subject: "", section: "", options: [] })) } }),
        });
        assert.equal(splitCalls, 1);
        const notes = (await q.getVault()).notes;
        const filed = notes.find((entry) => entry.folderId === folder.id)!;
        const full = (await q.getNote(filed.id))!;
        assert.ok(full.body.includes(url), full.body);
        assert.ok(renderToStaticMarkup(<NoteBody body={full.body} />).includes(thumbnailUrl(ID)));
        const receipt = await getReceipt(first);
        assert.equal(receipt!.items.length, 1);
        assert.deepEqual(receipt!.items.map((entry) => entry.destination.kind === "note" && entry.destination.noteId), [filed.id]);
      });
      pass("a real organise run files the shared video whole, with its link and thumbnail, even when the router drops the link");
    });
  } finally {
    settings.forEach((key, index) => { if (previous[index] === undefined) Reflect.deleteProperty(process.env, key); else process.env[key] = previous[index]; });
    await closeDb();
  }
}

async function main() {
  await offline();
  if (process.argv.includes("--database")) { loadEnvConfig(process.cwd()); await database(); }
  console.log(`All ${passed} share checks passed${process.argv.includes("--database") ? " (with database)" : " (offline)"}.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
