"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CaptureVideo } from "@/components/VideoCard";
import TokenGate from "@/components/TokenGate";
import { vaultFetch, type VaultJSON } from "@/components/vault-data";
import type { Receipt, ReceiptItem } from "@/lib/db/receipts";

type ReceiptJSON = Omit<Receipt, "capture"> & { capture: Omit<Receipt["capture"], "capturedAt"> & { capturedAt: string } };

const chip: React.CSSProperties = {
  display: "flex", width: "100%", textAlign: "left", gap: 12, alignItems: "flex-start", padding: "12px 14px",
  border: "1px solid #ddd", borderRadius: 12, background: "#fff", font: "inherit", color: "inherit", cursor: "pointer",
};
const counts = ["no things", "1 thing", "2 things", "3 things", "4 things", "5 things", "6 things", "7 things", "8 things", "9 things"];

function where(item: ReceiptItem): string {
  const d = item.destination;
  if (d.kind === "note") return `${d.folderName} › ${d.noteTitle}${d.section ? ` › ${d.section}` : ""}`;
  return d.kind === "waiting" ? "Waiting for you in Quick Calls" : "Not filed (you dismissed it)";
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
    <div role="dialog" aria-modal="true" aria-label="Move to" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.35)",
      display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 10 }} onClick={onClose}>
      <div style={{ background: "#fff", width: "100%", maxWidth: 640, maxHeight: "75vh", overflowY: "auto",
        borderRadius: "16px 16px 0 0", padding: 16 }} onClick={(event) => event.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ margin: "4px 0 8px", fontSize: 18 }}>Move to…</h2>
          <button type="button" onClick={onClose}>Cancel</button>
        </div>
        <p style={{ margin: "0 0 12px", color: "#555", overflowWrap: "anywhere" }}>“{item.text}”</p>
        {vault.folders.map((folder) => (
          <section key={folder.id} style={{ marginBottom: 12 }}>
            <h3 style={{ fontSize: 14, margin: "8px 0 4px", color: "#555" }}>{folder.name}</h3>
            {vault.notes.filter((note) => note.folderId === folder.id).map((note) => (
              <button key={note.id} type="button" disabled={busy || note.id === current}
                onClick={() => onMove({ noteId: note.id })} style={{ ...chip, marginBottom: 6, padding: "10px 12px" }}>
                {note.title}{note.id === current ? " (it's here now)" : ""}
              </button>
            ))}
            <button type="button" disabled={busy} onClick={() => onMove({ folderId: folder.id })}
              style={{ ...chip, padding: "10px 12px", borderStyle: "dashed", color: "#333" }}>
              + New note in {folder.name}
            </button>
          </section>
        ))}
      </div>
    </div>
  );
}

function ReceiptView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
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
      setReceipt(await fetchReceipt(id));
    } catch {
      setMessage("Could not move it. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!receipt) return <p role="status">Loading…</p>;
  const { capture, items, earlierNotes } = receipt;
  const filed = capture.status === "processed";
  return (
    <section style={{ maxWidth: 640 }}>
      <p><Link href="/captures">← Captures</Link></p>
      <time dateTime={capture.capturedAt} style={{ color: "#555" }}>{new Date(capture.capturedAt).toLocaleString()}</time>
      {!filed ? (
        <h1 style={{ fontSize: 22 }}>{capture.status === "pending" ? "Not filed yet. It will be soon." : capture.status === "skipped" ? "You chose to skip this one." : "This one couldn't be filed. It will be tried again."}</h1>
      ) : items.length ? (
        <>
          <h1 style={{ fontSize: 22, lineHeight: 1.3 }}>You said {counts[items.length] ?? `${items.length} things`}. Here’s where each one went.</h1>
          <ol style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" style={{ ...chip, cursor: item.destination.kind === "dismissed" ? "default" : "pointer",
                  outline: pointing && item.destination.kind === "note" ? "2px solid #2563eb" : undefined }}
                  onClick={() => void open(item)} aria-label={`${item.text}. ${where(item)}.${item.destination.kind === "note" ? " Tap to move." : item.destination.kind === "waiting" ? " Tap to open Quick Calls." : ""}`}>
                  <span aria-hidden="true" style={{ fontVariantNumeric: "tabular-nums", color: "#888", minWidth: 16 }}>{item.position}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", overflowWrap: "anywhere" }}>{item.text}</span>
                    <span style={{ display: "block", fontSize: 13, color: item.destination.kind === "note" ? "#287a35" : "#866000", marginTop: 4 }}>
                      {item.destination.kind === "note" ? "→ " : ""}{where(item)}{item.destination.kind === "note" && item.destination.moved ? " (moved by you)" : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {items.some((item) => item.destination.kind === "note") && (
            <p><button type="button" onClick={() => setPointing(true)}
              style={{ background: "none", border: 0, padding: 0, color: "#2563eb", textDecoration: "underline", font: "inherit", cursor: "pointer" }}>
              Something went to the wrong place</button>{pointing ? " · Tap the one that’s wrong." : ""}</p>
          )}
        </>
      ) : (
        <>
          <h1 style={{ fontSize: 22 }}>Filed before receipts existed. It went into:</h1>
          <ul>{earlierNotes.map((note) => <li key={note.noteId}><Link href={`/note/${note.noteId}`}>{note.folderName} › {note.noteTitle}</Link></li>)}</ul>
        </>
      )}
      {message && <p role="status">{message}</p>}
      <details style={{ marginTop: 16 }}>
        <summary>Every word you said is kept</summary>
        <><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "#333" }}>{capture.body}</p><CaptureVideo body={capture.body} /></>
      </details>
      {moving && vault && <MovePicker item={moving} vault={vault} busy={busy} onMove={(target) => void move(target)}
        onClose={() => setMoving(null)} />}
    </section>
  );
}

export default function ReceiptPage() {
  return <TokenGate><ReceiptView /></TokenGate>;
}
