"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CaptureVideo } from "@/components/VideoCard";
import TokenGate from "@/components/TokenGate";
import { forgetVault, vaultFetch, type VaultJSON } from "@/components/vault-data";
import { CheckCircleIcon, ChevronLeftIcon } from "@/components/icons";
import { ErrorNote, Loading } from "@/components/ui";
import { when } from "@/components/when";
import type { Receipt, ReceiptItem } from "@/lib/db/receipts";

type ReceiptJSON = Omit<Receipt, "capture"> & { capture: Omit<Receipt["capture"], "capturedAt"> & { capturedAt: string } };

const counts = ["no things", "1 thing", "2 things", "3 things", "4 things", "5 things", "6 things", "7 things", "8 things", "9 things"];

function where(item: ReceiptItem): string {
  const d = item.destination;
  if (d.kind === "note") return `${d.folderName} › ${d.noteTitle}${d.section ? ` › ${d.section}` : ""}`;
  return d.kind === "waiting" ? "Waiting for you to decide" : "Not filed (you dismissed it)";
}

function Destination({ item }: { item: ReceiptItem }) {
  const d = item.destination;
  if (d.kind === "note") return <span className="meta"><span className="pill">{d.folderName}</span>
    {d.noteTitle}{d.section ? ` › ${d.section}` : ""}{d.moved ? " (moved by you)" : ""}</span>;
  return <span className="meta"><span className={`pill ${d.kind === "waiting" ? "amber" : "grey"}`}>{d.kind === "waiting" ? "Needs you" : "Not filed"}</span>
    {d.kind === "waiting" ? "Mynd wasn't sure. Tap to choose where it goes." : "You dismissed it"}</span>;
}

async function fetchReceipt(id: string): Promise<ReceiptJSON> {
  const response = await vaultFetch(`/api/captures/${id}/receipt`);
  if (response.status === 404) throw new Error("That capture isn't in your vault.");
  if (!response.ok) throw new Error("Could not load this capture. Reload to try again.");
  return (await response.json()).receipt;
}

function MovePicker({ item, vault, onMove, onClose, busy }: {
  item: ReceiptItem; vault: VaultJSON; busy: boolean;
  onMove: (target: { noteId: string } | { folderId: string }) => void; onClose: () => void;
}) {
  const current = item.destination.kind === "note" ? item.destination.noteId : null;
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Move to" onClick={(event) => event.stopPropagation()}>
        <div className="grabber" aria-hidden="true" />
        <div className="spread">
          <h2 className="card-title" style={{ fontSize: 18 }}>Move to…</h2>
          <button type="button" className="btn small" onClick={onClose}>Cancel</button>
        </div>
        <p className="small" style={{ overflowWrap: "anywhere" }}>“{item.text}”</p>
        {vault.folders.map((folder) => (
          <section key={folder.id} className="stack" style={{ gap: 6 }}>
            <h3 className="eyebrow">{folder.name}</h3>
            <div className="chips">
              {vault.notes.filter((note) => note.folderId === folder.id).map((note) => (
                <button key={note.id} type="button" className="chip" disabled={busy || note.id === current}
                  aria-pressed={note.id === current} onClick={() => onMove({ noteId: note.id })}>
                  {note.title}{note.id === current ? " (it's here now)" : ""}
                </button>
              ))}
              <button type="button" className="chip" disabled={busy} onClick={() => onMove({ folderId: folder.id })}
                style={{ borderStyle: "dashed" }}>+ New note in {folder.name}</button>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function ReceiptView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const fresh = useSearchParams().get("new") === "1";
  const [receipt, setReceipt] = useState<ReceiptJSON | null>(null);
  const [vault, setVault] = useState<VaultJSON | null>(null);
  const [error, setError] = useState("");
  const [moving, setMoving] = useState<ReceiptItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pointing, setPointing] = useState(false);

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const next = await fetchReceipt(id);
        if (live) setReceipt(next);
      } catch (caught) {
        if (live) setError(caught instanceof Error ? caught.message : "Could not load this capture.");
      }
    }
    void load();
    return () => { live = false; };
  }, [id]);

  async function open(item: ReceiptItem) {
    if (item.destination.kind === "waiting") { router.push("/quick-calls"); return; }
    if (item.destination.kind !== "note") return;
    setMessage("");
    if (!vault) {
      const response = await vaultFetch("/api/vault");
      if (!response.ok) { setMessage("Could not load your folders. Try again."); return; }
      setVault(await response.json());
    }
    setMoving(item);
  }

  async function move(target: { noteId: string } | { folderId: string }) {
    if (!moving) return;
    setBusy(true);
    try {
      const response = await vaultFetch(`/api/capture-items/${moving.id}/move`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(target),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(result.error ?? "Could not move it. Try again."); return; }
      setMessage(result.removedFromOriginal ? "Moved." : "Copied to the new place. The old note was edited since, so it was left as it is.");
      setMoving(null);
      setPointing(false);
      setVault(null);
      forgetVault();
      setReceipt(await fetchReceipt(id));
    } catch {
      setMessage("Could not move it. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <main className="page"><ErrorNote>{error}</ErrorNote></main>;
  if (!receipt) return <main className="page"><Loading cards={2} /></main>;
  const { capture, items, earlierNotes } = receipt;
  const filed = capture.status === "processed";
  const count = counts[items.length] ?? `${items.length} things`;
  return (
    <main className="page" style={{ minHeight: "100%" }}>
      <Link href="/captures" className="back phone-only"><ChevronLeftIcon size={18} />Captures</Link>
      <header className="page-head" style={{ gap: 6 }}>
        <p className="row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: filed ? "var(--green)" : capture.status === "failed" ? "var(--red)" : "var(--amber-ink)" }}>
          <CheckCircleIcon size={20} strokeWidth={2.2} />
          {filed ? `Filed · said ${when(capture.capturedAt).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}`
            : fresh ? "Saved just now" : `Saved · ${when(capture.capturedAt)}`}
        </p>
        <h1 className="title" style={{ fontSize: 28 }}>{!filed ? capture.status === "pending" ? "Saved. It gets filed at the next run."
          : capture.status === "skipped" ? "You chose to skip this one." : "This one couldn't be filed yet. It will be tried again."
          : items.length ? `You said ${count}. Here’s where each one went.` : "Filed before receipts existed. It went into:"}</h1>
        {capture.status === "pending" && <p className="lede">Mynd files twice a day. This page then shows where each part went.</p>}
      </header>
      {filed && items.length > 0 && <>
        <ol className="card list" style={{ listStyle: "none", margin: 0 }}>
          {items.map((item) => (
            <li key={item.id} className="list-row" style={{ padding: 0 }}>
              <button type="button" onClick={() => void open(item)}
                style={{ all: "unset", cursor: item.destination.kind === "dismissed" ? "default" : "pointer", display: "flex", flexDirection: "column",
                  gap: 6, padding: "14px 0", borderRadius: 8, outline: pointing && item.destination.kind === "note" ? "2px solid var(--violet)" : undefined,
                  outlineOffset: 4 }}
                aria-label={`${item.text}. ${where(item)}.${item.destination.kind === "note" ? " Tap to move." : item.destination.kind === "waiting" ? " Tap to decide." : ""}`}>
                <span className="list-text" style={{ overflowWrap: "anywhere" }}>“{item.text}”</span>
                <Destination item={item} />
              </button>
            </li>
          ))}
        </ol>
      </>}
      {filed && !items.length && <section className="card list">
        {earlierNotes.map((note) => <Link key={note.noteId} href={`/note/${note.noteId}`} className="list-row">
          <span className="meta"><span className="pill">{note.folderName}</span>{note.noteTitle}</span></Link>)}
      </section>}
      {message && <p role="status" className="notice ok">{message}</p>}
      {pointing && <p role="status" className="notice">Tap the one that’s in the wrong place.</p>}
      <details className="card green">
        <summary style={{ cursor: "pointer", listStyle: "none" }}>
          <strong style={{ display: "block", fontSize: 14 }}>Every word you said is kept.</strong>
          <span style={{ fontSize: 13, lineHeight: 1.45, color: "#24533a" }}>Nothing was added that you didn’t say. Tap to read it as you said it.</span>
        </summary>
        <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "var(--ink-2)", fontSize: 15, marginTop: 10 }}>{capture.body}</p>
        <CaptureVideo body={capture.body} />
      </details>
      <div className="actions">
        <button type="button" className="btn primary block" onClick={() => router.push(fresh ? "/" : "/captures")}>Done</button>
        {filed && items.some((item) => item.destination.kind === "note") && !pointing &&
          <button type="button" className="btn ghost block" onClick={() => setPointing(true)}>Something went to the wrong place</button>}
      </div>
      {moving && vault && <MovePicker item={moving} vault={vault} busy={busy} onMove={(target) => void move(target)}
        onClose={() => setMoving(null)} />}
    </main>
  );
}

export default function ReceiptPage() {
  return <TokenGate><Suspense fallback={null}><ReceiptView /></Suspense></TokenGate>;
}
