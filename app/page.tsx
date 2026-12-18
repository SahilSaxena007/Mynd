"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import AccountBar from "@/components/AccountBar";
import PrepCalls from "@/components/PrepCalls";
import { useVault, vaultFetch } from "@/components/vault-data";
import { extractTodoTasks } from "@/lib/note-tasks";
import { dueOf } from "@/lib/today/due";

// B6: Today, the home screen. What is due, one thing from weeks ago, and what was filed since
// yesterday. "Before your 2pm call" joins it with the calendar (B7).
type TodayJSON = {
  filed: { items: { captureId: string; capturedAt: string; text: string; noteId: string | null; noteTitle: string | null;
    folderName: string | null; waiting: boolean }[]; captures: number };
  resurfaced: { id: string; title: string; excerpt: string; folderName: string; updatedAt: string } | null;
  meetingsToName: number;
};

const section: React.CSSProperties = { margin: "28px 0 8px", fontSize: 14, letterSpacing: ".04em", textTransform: "uppercase", color: "#666" };
const card: React.CSSProperties = { display: "block", border: "1px solid #e3e3e3", borderRadius: 12, padding: "12px 14px",
  color: "inherit", textDecoration: "none" };

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function weeksAgo(value: string) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days >= 60) return `${Math.floor(days / 30)} months ago`;
  return days >= 14 ? `${Math.floor(days / 7)} weeks ago` : `${days} days ago`;
}

// Plain words for a short preview: no Markdown marks, no to-do boxes.
function plain(markdown: string) {
  return markdown.replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/gm, "")
    .replace(/(\*\*|__|\*|_|\+\+|==(\{\w+\})?|`)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
}

function Today() {
  const { vault, error: vaultError } = useVault();
  const [today, setToday] = useState<TodayJSON | null>(null);
  const [error, setError] = useState("");
  const [now] = useState(() => new Date());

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
    return () => { live = false; };
  }, [now]);

  const todos = vault?.notes.flatMap((note) => {
    const lines = note.body.split(/\r\n|\n|\r/);
    return extractTodoTasks(note.body).map(({ line }) => ({ note, text: plain(lines[line - 1] ?? ""), due: dueOf(lines[line - 1] ?? "", now) }));
  }) ?? [];
  const due = todos.filter((todo) => todo.due && todo.due.offset <= 2)
    .sort((a, b) => a.due!.offset - b.due!.offset).slice(0, 8);
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return <main style={{ maxWidth: 680, margin: "0 auto", fontFamily: "system-ui, sans-serif", fontSize: 17, lineHeight: 1.5, color: "#222", overflowWrap: "anywhere" }}>
    <style jsx>{`main :global(a) { color: #245bc4; }`}</style>
    <p style={{ margin: "8px 0 0", color: "#666" }}>{now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
    <h1 style={{ margin: "0 0 8px" }}>{greeting}</h1>
    {(error || vaultError) && <p role="alert">{error || vaultError}</p>}

    <PrepCalls />

    {today && today.meetingsToName > 0 && <Link href="/meetings" style={{ ...card, background: "#eaf1ff", borderColor: "#c9dafc", marginTop: 12 }}>
      <strong>{today.meetingsToName === 1 ? "A meeting is" : `${today.meetingsToName} meetings are`} waiting for names</strong>
      <span style={{ display: "block", fontSize: 14, color: "#444" }}>Who was it with, and what was it about? Then it files itself.</span>
    </Link>}

    {vault && <>
      <h2 style={section}>Due soon</h2>
      {due.length ? <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {due.map((todo, index) => <li key={`${todo.note.id}-${index}`}>
          <Link href={`/note/${todo.note.id}`} style={{ ...card, display: "flex", gap: 12, alignItems: "baseline" }}>
            <span style={{ fontSize: 13, fontWeight: 600, minWidth: 76, color: todo.due!.offset < 0 ? "#b42318" : todo.due!.offset === 0 ? "#b45309" : "#555" }}>{todo.due!.label}</span>
            <span style={{ flex: 1 }}>{todo.text}<span style={{ display: "block", fontSize: 13, color: "#888" }}>{todo.note.title}</span></span>
          </Link>
        </li>)}
      </ul> : <p style={{ margin: 0, color: "#555" }}>Nothing with a day on it in the next two days.</p>}
      {todos.length > 0 && <p style={{ margin: "8px 0 0" }}><Link href="/todo">All to-dos ({todos.length})</Link></p>}
    </>}

    {today?.resurfaced && <>
      <h2 style={section}>From a while ago</h2>
      <Link href={`/note/${today.resurfaced.id}`} style={{ ...card, background: "#fbfaf6" }}>
        <span style={{ fontSize: 13, color: "#777" }}>{today.resurfaced.folderName} · {weeksAgo(today.resurfaced.updatedAt)}</span>
        <strong style={{ display: "block", fontSize: 19, margin: "2px 0 4px" }}>{today.resurfaced.title}</strong>
        <span style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", color: "#444" }}>
          {plain(today.resurfaced.excerpt)}</span>
      </Link>
    </>}

    {today && <>
      <h2 style={section}>Filed since yesterday</h2>
      {today.filed.items.length ? <>
        <p style={{ margin: "0 0 8px", color: "#555" }}>{today.filed.items.length} {today.filed.items.length === 1 ? "thing" : "things"} from {today.filed.captures} {today.filed.captures === 1 ? "capture" : "captures"}.</p>
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 6 }}>
          {today.filed.items.map((item, index) => <li key={`${item.captureId}-${index}`}>
            <Link href={`/captures/${item.captureId}`} style={{ ...card, padding: "8px 12px" }}>
              <span style={{ display: "block" }}>{item.text}</span>
              <span style={{ fontSize: 13, color: item.noteTitle ? "#287a35" : "#866000" }}>
                {item.noteTitle ? `→ ${item.folderName} › ${item.noteTitle}` : item.waiting ? "Waiting for you in Quick Calls" : "Not filed"}</span>
            </Link>
          </li>)}
        </ul>
      </> : <p style={{ margin: 0, color: "#555" }}>{today.filed.captures
        ? `${today.filed.captures} ${today.filed.captures === 1 ? "capture" : "captures"} filed.`
        : <>Nothing new since yesterday. <Link href="/capture">Say something</Link>.</>}</p>}
    </>}

    {vault && vault.openQuickCalls > 0 && <p style={{ marginTop: 24 }}>
      <Link href="/quick-calls">{vault.openQuickCalls} {vault.openQuickCalls === 1 ? "item needs" : "items need"} a decision</Link></p>}
    <p style={{ marginTop: 24 }}><Link href="/calendar">Book something in your calendar →</Link></p>
    {!today && !error && <p role="status">Loading…</p>}
    <AccountBar />
  </main>;
}

export default function Home() {
  return <TokenGate><Today /></TokenGate>;
}
