"use client";

import { use } from "react";
import Link from "next/link";
import TokenGate from "@/components/TokenGate";
import { useVault } from "@/components/vault-data";
import { folderColor, spaceBlurb } from "@/components/folder-colors";
import { ChevronLeftIcon } from "@/components/icons";
import { ErrorNote, Loading, PageHead } from "@/components/ui";

function ago(value: string) {
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  return days < 14 ? `${days} days ago` : new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function FolderView({ slug }: { slug: string }) {
  const { vault, error } = useVault();
  const folder = vault?.folders.find((folder) => folder.slug === slug);
  const notes = vault?.notes.filter((note) => note.folderId === folder?.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  return <main className="page">
    <Link href="/vault" className="back phone-only"><ChevronLeftIcon size={18} />Spaces</Link>
    {error ? <ErrorNote>{error}</ErrorNote> : !vault ? <Loading cards={1} />
      : !folder ? <PageHead title="Space not found" lede={<Link href="/vault">See all spaces</Link>} /> : <>
        <PageHead kicker={<span className="row" style={{ gap: 8 }}><span className="swatch" style={{ background: folderColor(folder) }} />
          {notes!.length} {notes!.length === 1 ? "note" : "notes"}</span>} title={folder.name} lede={spaceBlurb(folder.description) || undefined} />
        {!notes?.length ? <p className="card empty">Nothing here yet. Say something and Mynd files it.</p>
          : <section className="card list">
            {notes.map((note) => <Link key={note.id} href={`/note/${note.id}`} className="list-row">
              <span className="list-title">{note.title}</span>
              {note.summary && <span className="small" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{note.summary}</span>}
              <span className="tiny">Edited {ago(note.updatedAt)}</span>
            </Link>)}
          </section>}
      </>}
  </main>;
}

export default function FolderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <TokenGate><FolderView key={slug} slug={slug} /></TokenGate>;
}
