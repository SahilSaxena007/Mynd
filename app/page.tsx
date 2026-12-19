"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import TokenGate from "@/components/TokenGate";
import AccountBar from "@/components/AccountBar";
import PrepCalls from "@/components/PrepCalls";
import { useCapture } from "@/components/CaptureSheet";
import { MicIcon } from "@/components/icons";
import { CardSkeleton, ErrorNote } from "@/components/ui";
import { forgetVault, useVault, vaultFetch, type NoteJSON } from "@/components/vault-data";
import { extractTodoTasks, toggleTaskLine } from "@/lib/note-tasks";
import { dueOf } from "@/lib/today/due";
import { WELCOMED } from "@/components/first-run";

// B6/B10: Today, the home screen. What needs you (Quick Calls and meetings to name folded in), what's
// due, one idea from weeks ago, and what was filed since yesterday. "Before your 2pm call" joins it
// with the calendar (B7).
type TodayJSON = {
  filed: { items: { captureId: string; capturedAt: string; text: string; noteId: string | null; noteTitle: string | null;
    folderName: string | null; waiting: boolean }[]; captures: number };
  resurfaced: { id: string; title: string; excerpt: string; folderName: string; updatedAt: string } | null;
  meetingsToName: number;
};


const SNOOZED = "mynd-idea-snoozed";

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function weeksAgo(value: string) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days >= 60) return `${Math.floor(days / 30)} months ago`;
  if (days >= 14) return `${Math.floor(days / 7)} weeks ago`;
  return days <= 1 ? "yesterday" : `${days} days ago`;
}

// Plain words for a short preview: no Markdown marks, no to-do boxes.
function plain(markdown: string) {
  return markdown.replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/gm, "")
    .replace(/(\*\*|__|\*|_|\+\+|==(\{\w+\})?|`)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

function stored(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function Today() {
  const router = useRouter();
  const { open } = useCapture();
  const { vault, error: vaultError, setVault, reload } = useVault();
  const [today, setToday] = useState<TodayJSON | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [snoozed, setSnoozed] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const saving = useRef(false);

  useEffect(() => {
    let live = true;
    async function load() {
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      try {
        const response = await vaultFetch(`/api/today?since=${encodeURIComponent(yesterday.toISOString())}&day=${localDay(now)}`);
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (live) setToday(result);
      } catch {
        if (live) setError("Could not load Today. Reload to try again.");
      }
    }
    void load();
    vaultFetch("/api/me").then(async (response) => {
      if (response.ok) {
        const first = ((await response.json()).user?.name ?? "").trim().split(/\s+/)[0] ?? "";
        if (live) setName(first);
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [now]);

  // Local storage only exists in the browser, so the snoozed idea is read after mount.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSnoozed(stored(SNOOZED));
  }, []);

  // A brand-new vault starts with the first run (calendar, spaces, a first capture).
  useEffect(() => {
    if (vault && today && vault.notes.length === 0 && today.filed.captures === 0 && !stored(WELCOMED)) router.replace("/welcome");
  }, [vault, today, router]);

  const todos = vault?.notes.flatMap((note) => {
    const lines = note.body.split(/\r\n|\n|\r/);
    return extractTodoTasks(note.body).map(({ line }) => ({ note, line, text: plain(lines[line - 1] ?? ""), due: dueOf(lines[line - 1] ?? "", now) }));
  }) ?? [];
  const dueToday = todos.filter((todo) => todo.due && todo.due.offset <= 0).sort((a, b) => a.due!.offset - b.due!.offset);
  const soon = todos.filter((todo) => todo.due && todo.due.offset > 0 && todo.due.offset <= 2).sort((a, b) => a.due!.offset - b.due!.offset);
  const decisions = vault?.openQuickCalls ?? 0;
  const toName = today?.meetingsToName ?? 0;
  const needYou = decisions + toName + dueToday.length;
  const hour = now.getHours();
  const greeting = `${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}${name ? `, ${name}` : ""}`;
  const idea = today?.resurfaced && today.resurfaced.id !== snoozed ? today.resurfaced : null;
  const filed = today?.filed;
  const spaces = new Set(filed?.items.filter((item) => item.folderName).map((item) => item.folderName)).size;
  const waiting = filed?.items.filter((item) => item.waiting).length ?? 0;

  async function tick(note: NoteJSON, line: number) {
    if (saving.current) return;
    saving.current = true;
    const key = `${note.id}:${line}`;
    setTicked((current) => new Set(current).add(key));
    setMessage("");
    try {
      const response = await vaultFetch(`/api/note/${encodeURIComponent(note.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: toggleTaskLine(note.body, line), updatedAt: note.updatedAt }), signal: AbortSignal.timeout(15000),
      });
      if (response.status === 409) { await reload(); setMessage("That note changed somewhere else; refreshed."); return; }
      if (!response.ok) throw new Error();
      const result: { note: NoteJSON } = await response.json();
      forgetVault();
      setVault((current) => current && { ...current, notes: current.notes.map((entry) => entry.id === note.id ? result.note : entry) });
    } catch {
      setMessage("Couldn't tick that off. Try again.");
    } finally {
      setTicked((current) => { const next = new Set(current); next.delete(key); return next; });
      saving.current = false;
    }
  }

  function snooze(id: string) {
    setSnoozed(id);
    try { window.localStorage.setItem(SNOOZED, id); } catch { /* it comes back on reload; no harm */ }
  }

  function todoRow(todo: (typeof todos)[number], showLabel: boolean) {
    const key = `${todo.note.id}:${todo.line}`;
    const late = todo.due!.offset < 0;
    return <label key={key} className={`check${ticked.has(key) ? " done" : ""}`}>
      <input type="checkbox" checked={ticked.has(key)} disabled={ticked.has(key)} onChange={() => void tick(todo.note, todo.line)} />
      <span style={{ flex: 1 }}>{todo.text}</span>
      {(showLabel || late) && <span className={`due${late ? " late" : ""}`}>{todo.due!.label}</span>}
    </label>;
  }

  const loading = !today || !vault;
  const failed = error || vaultError;
  return <main className="page wide">
    <header className="page-head row">
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <p className="kicker">{now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="title">{greeting}</h1>
        {loading ? !failed && <span className="skeleton line" style={{ width: 260, marginTop: 6 }} aria-hidden="true" />
          : <p className="lede">{needYou ? `${plural(needYou, "thing")} ${needYou === 1 ? "needs" : "need"} you today.` : "Nothing needs you today."} Everything else is filed.</p>}
      </div>
      <button type="button" className="talk-btn desktop-only" onClick={() => open()}>
        <MicIcon size={18} /> Talk or type <kbd>Space</kbd></button>
    </header>
    <ErrorNote>{failed}</ErrorNote>
    {message && <p role="status" className="notice">{message}</p>}

    {loading ? !failed && <div className="today-cols" role="status" aria-label="Loading">
      <div className="col"><CardSkeleton lines={4} /><CardSkeleton lines={2} /></div>
      <div className="col"><CardSkeleton lines={3} /></div>
      <div className="col"><CardSkeleton lines={3} tall /></div>
    </div> : <div className="today-cols stagger-cols">
      <div className="col">
        <PrepCalls className="o1" onRecord={() => open("meeting")} />
        {filed && <section className="card o5">
          <div className="card-head"><h2>Filed since yesterday</h2>{filed.captures > 0 && <span className="meta">{plural(filed.captures, "capture")}</span>}</div>
          {filed.captures ? <p className="body-text">{plural(filed.captures, "capture")}{filed.items.length ? ` became ${plural(filed.items.length, "item")}${spaces ? ` in ${plural(spaces, "space")}` : ""}` : " filed"}.
            {waiting ? ` ${waiting} ${waiting === 1 ? "waits" : "wait"} for you to decide.` : " Every word is kept."}</p>
            : <p className="body-text muted">Nothing new since yesterday.</p>}
          {filed.captures ? <Link href="/captures" className="text-link">See where each went</Link>
            : <button type="button" className="link-btn text-link" style={{ alignSelf: "flex-start" }} onClick={() => open()}>Say something</button>}
        </section>}
      </div>
      <div className="col">
        {(decisions > 0 || toName > 0) && <section className="card amber o2">
          <div className="card-head"><h2>Needs you</h2><span className="meta" style={{ color: "var(--amber-ink)" }}>{plural(decisions + toName, "thing")}</span></div>
          {decisions > 0 && <Link href="/quick-calls" className="need-row">
            <span><strong>{decisions === 1 ? "1 thing" : `${decisions} things`}</strong> Mynd wasn&apos;t sure where to put</span>
            <span className="text-link" style={{ color: "var(--amber-ink)" }}>Decide</span></Link>}
          {toName > 0 && <Link href="/meetings" className="need-row">
            <span><strong>{toName === 1 ? "A meeting" : `${toName} meetings`}</strong> {toName === 1 ? "is" : "are"} waiting for names</span>
            <span className="text-link" style={{ color: "var(--amber-ink)" }}>Name</span></Link>}
        </section>}
        <section className="card o3">
          <div className="card-head"><h2>To do today</h2>
            <span className="meta">{dueToday.length ? `${dueToday.length} due` : "All clear"}</span></div>
          {dueToday.length === 0 && <p className="body-text muted">Nothing due today.</p>}
          {dueToday.slice(0, 8).map((todo) => todoRow(todo, false))}
          {soon.length > 0 && <>
            <p className="section-label">Coming up</p>
            {soon.slice(0, 5).map((todo) => todoRow(todo, true))}
          </>}
          {todos.length > 0 && <Link href="/todo" className="text-link">All to-dos ({todos.length})</Link>}
        </section>
      </div>
      <div className="col">
        {idea && <section className="card violet o4">
          <p className="eyebrow">An idea from {weeksAgo(idea.updatedAt)} · {idea.folderName}</p>
          <h2 className="card-h">{idea.title}</h2>
          <blockquote className="body-text hang clamp" style={{ margin: 0, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            &ldquo;{plain(idea.excerpt)}&rdquo;</blockquote>
          <div className="row">
            <Link href={`/note/${idea.id}`} className="btn soft">Open the note</Link>
            <button type="button" className="btn ghost" style={{ color: "#4a31a8" }} onClick={() => snooze(idea.id)}>Not now</button>
          </div>
        </section>}
        <Link href="/calendar" className="card o6" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <span className="card-h" style={{ fontSize: 17 }}>Book something in your calendar</span><span className="text-link" aria-hidden="true">→</span>
        </Link>
      </div>
    </div>}
    <div className="phone-only"><AccountBar /></div>
  </main>;
}

export default function Home() {
  return <TokenGate><Today /></TokenGate>;
}
