"use client";

import Link from "next/link";
import TokenGate from "@/components/TokenGate";
import AccountBar from "@/components/AccountBar";
import { useVault } from "@/components/vault-data";
import { folderColor, noteCounts, orderSpaces, spaceBlurb } from "@/components/folder-colors";
import { ErrorNote, Loading, PageHead } from "@/components/ui";
import { extractTodoTasks } from "@/lib/note-tasks";

// B10: Spaces (the folders, renamed), each with its colour and how many notes it holds.
function relativeTime(value: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  for (const [size, unit] of [[86400, "day"], [3600, "hour"], [60, "minute"]] as const) {
    if (seconds >= size) {
      const count = Math.floor(seconds / size);
      return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
    }
  }
  return "just now";
}

function Spaces() {
  const { vault, error } = useVault();
  if (error) return <main className="page"><ErrorNote>{error}</ErrorNote></main>;
  if (!vault) return <main className="page"><Loading cards={2} /></main>;
  const counts = noteCounts(vault.notes);
  const todoCount = vault.notes.reduce((count, note) => count + extractTodoTasks(note.body).length, 0);
  const run = vault.lastRun;
  return <main className="page">
    <PageHead title="Spaces" kicker={run ? run.status === "failed"
      ? "Organising didn't finish. Your thoughts are safe and will be filed next run."
      : <>Last organised <time dateTime={run.finishedAt}>{relativeTime(run.finishedAt)}</time></> : "Not organised yet"}
      lede={`${vault.notes.length} ${vault.notes.length === 1 ? "note" : "notes"} in ${vault.folders.length} spaces.`} />
    <section className="card list" aria-label="Your spaces">
      {orderSpaces(vault.folders, counts).map((folder) => {
        const count = counts.get(folder.id) ?? 0;
        return <Link key={folder.id} href={`/folder/${encodeURIComponent(folder.slug)}`} className="list-row split">
          <span className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start", gap: 12, minWidth: 0 }}>
            <span className="swatch" style={{ background: folderColor(folder), marginTop: 6 }} />
            <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span className="list-title">{folder.name}</span>
              {spaceBlurb(folder.description) && <span className="small">{spaceBlurb(folder.description)}</span>}
            </span>
          </span>
          <span className="strong" style={{ fontSize: 14, color: "var(--ink-3)" }}>{count}</span>
        </Link>;
      })}
    </section>
    <section className="card list">
      <Link href="/todo" className="list-row split"><span className="list-title">To do</span><span className="count">{todoCount}</span></Link>
      <Link href="/quick-calls" className="list-row split"><span className="list-title">Waiting for a decision</span>
        <span className="count">{vault.openQuickCalls}</span></Link>
    </section>
    <AccountBar />
  </main>;
}

export default function VaultPage() {
  return <TokenGate><Spaces /></TokenGate>;
}
