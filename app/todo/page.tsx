"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import TokenGate from "@/components/TokenGate";
import NoteBody from "@/components/NoteBody";
import { ChevronLeftIcon } from "@/components/icons";
import { folderColor } from "@/components/folder-colors";
import { ErrorNote, Loading, PageHead } from "@/components/ui";
import { useVault, vaultFetch, type NoteJSON } from "@/components/vault-data";
import { extractTodoTasks, toggleTaskLine } from "@/lib/note-tasks";

function Todo() {
  const { vault, error, reload, setVault } = useVault();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  async function tick(note: NoteJSON, line: number) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setMessage("");
    try {
      const response = await vaultFetch(`/api/note/${encodeURIComponent(note.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: toggleTaskLine(note.body, line), updatedAt: note.updatedAt }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 409) {
        await reload();
        setMessage("This note changed; refreshed.");
        return;
      }
      if (!response.ok) throw new Error();
      const result: { note: NoteJSON } = await response.json();
      setVault((current) => current && { ...current,
        notes: current.notes.map((entry) => entry.id === note.id ? result.note : entry) });
    } catch {
      setMessage("Could not confirm the save. Reload to check the saved note, or try again.");
    } finally { pending.current = false; setSaving(false); }
  }

  const groups = vault?.folders.flatMap((folder) => vault.notes
    .filter((note) => note.folderId === folder.id)
    .map((note) => ({ folder, note, tasks: extractTodoTasks(note.body) }))
    .filter(({ tasks }) => tasks.length)) ?? [];

  const total = groups.reduce((count, group) => count + group.tasks.length, 0);
  return <main className="page">
    <Link href="/vault" className="back phone-only"><ChevronLeftIcon size={18} />Spaces</Link>
    <PageHead title="To do" lede={vault ? total ? `${total} open, from ${groups.length} ${groups.length === 1 ? "note" : "notes"}.` : "Nothing to do." : undefined} />
    <ErrorNote>{error}</ErrorNote>
    {message && <p role="status" className="notice">{message}</p>}
    {saving && <p role="status" className="small">Saving…</p>}
    {!vault ? !error && <Loading cards={2} head={false} /> : groups.map(({ folder, note, tasks }) => <section key={note.id} className="card">
      <div className="spread">
        <Link href={`/note/${encodeURIComponent(note.id)}`} className="card-title" style={{ color: "inherit" }}>{note.title}</Link>
        <span className="row small" style={{ flexWrap: "nowrap", gap: 6 }}><span className="swatch" style={{ background: folderColor(folder) }} />{folder.name}</span>
      </div>
      {tasks.map(({ line }) => <NoteBody key={line} body={note.body} taskLine={line}
        disabled={saving} onToggle={(sourceLine) => void tick(note, sourceLine)} />)}
    </section>)}
  </main>;
}

export default function TodoPage() { return <TokenGate><Todo /></TokenGate>; }
