"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import TokenGate from "@/components/TokenGate";
import NoteBody, { toggleTaskLine } from "@/components/NoteBody";
import { useVault, vaultFetch, type NoteJSON } from "@/components/vault-data";
import { noteFontVariables } from "@/components/note-fonts";
import { NOTE_STYLES, type NoteStyle } from "@/lib/note-styles";
import { HIGHLIGHTS, type Highlight } from "@/lib/note-marks";
import { isLongNote, toggleBullets, toggleHeading, wrapSelection, type Edit } from "@/lib/note-format";

type StyledNote = NoteJSON & { style: NoteStyle };
type Origins = {
  captures: { id: string; body: string; capturedAt: string; kind: string; meetingTitle: string | null }[];
  related: { id: string; title: string; folderName: string }[];
};

const tool: React.CSSProperties = { minWidth: 44, minHeight: 44, font: "inherit", fontSize: 16, borderRadius: 8,
  border: "1px solid #ccc", background: "#fff", color: "#222", cursor: "pointer" };

// Copy puts the note on the clipboard twice: as formatted text for apps that take it, and as plain
// text (no Markdown marks) for those that don't.
async function copyNote(title: string, element: HTMLElement): Promise<boolean> {
  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("style").forEach((node) => node.remove());
  clone.querySelectorAll("input[type=checkbox]").forEach((box) => {
    box.replaceWith(document.createTextNode((box as HTMLInputElement).checked ? "☑ " : "☐ "));
  });
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-10000px;top:0;width:600px;white-space:normal";
  holder.appendChild(clone);
  document.body.appendChild(holder);
  const plain = `${title}\n\n${clone.innerText.replace(/\n{3,}/g, "\n\n").trim()}\n`;
  const html = `<h1>${title.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</h1>${clone.innerHTML}`;
  holder.remove();
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }),
      })]);
    } else {
      await navigator.clipboard.writeText(plain);
    }
    return true;
  } catch {
    return false;
  }
}

function Toolbar({ area, draft, setDraft, disabled }: {
  area: React.RefObject<HTMLTextAreaElement | null>; draft: string; setDraft: (value: string) => void; disabled: boolean;
}) {
  function apply(change: (edit: Edit) => Edit) {
    const box = area.current;
    if (!box) return;
    const next = change({ text: draft, start: box.selectionStart, end: box.selectionEnd });
    setDraft(next.text);
    requestAnimationFrame(() => { box.focus(); box.setSelectionRange(next.start, next.end); });
  }
  const mark = (open: string, close = open) => () => apply((edit) => wrapSelection(edit, open, close));
  return <div role="toolbar" aria-label="Formatting" style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0" }}>
    <button type="button" style={tool} disabled={disabled} onClick={() => apply(toggleHeading)} aria-label="Heading">H</button>
    <button type="button" style={{ ...tool, fontWeight: 800 }} disabled={disabled} onClick={mark("**")} aria-label="Bold">B</button>
    <button type="button" style={{ ...tool, fontStyle: "italic" }} disabled={disabled} onClick={mark("*")} aria-label="Italic">I</button>
    <button type="button" style={{ ...tool, textDecoration: "underline" }} disabled={disabled} onClick={mark("++")} aria-label="Underline">U</button>
    <button type="button" style={tool} disabled={disabled} onClick={() => apply(toggleBullets)} aria-label="Bullet list">•</button>
    {(Object.keys(HIGHLIGHTS) as Highlight[]).map((color) => (
      <button key={color} type="button" disabled={disabled} aria-label={`Highlight ${color}`}
        onClick={mark(color === "yellow" ? "==" : `=={${color}}`, "==")}
        style={{ ...tool, background: HIGHLIGHTS[color] }}>A</button>
    ))}
  </div>;
}

function StylePicker({ value, onChange, disabled }: { value: NoteStyle; onChange: (style: NoteStyle) => void; disabled: boolean }) {
  return <div role="radiogroup" aria-label="Writing style" style={{ display: "flex", gap: 6, overflowX: "auto", padding: "4px 0" }}>
    {(Object.keys(NOTE_STYLES) as NoteStyle[]).map((style) => (
      <button key={style} type="button" role="radio" aria-checked={value === style} disabled={disabled}
        onClick={() => onChange(style)}
        style={{ ...tool, padding: "4px 10px", whiteSpace: "nowrap", fontFamily: NOTE_STYLES[style].font,
          fontWeight: style === "display" ? 800 : 400, borderColor: value === style ? "#245bc4" : "#ccc",
          boxShadow: value === style ? "inset 0 0 0 1px #245bc4" : undefined }}>
        {NOTE_STYLES[style].label}
      </button>
    ))}
  </div>;
}

function NoteView({ id }: { id: string }) {
  const { vault, error: vaultError } = useVault();
  const [note, setNote] = useState<StyledNote | null>(null);
  const [origins, setOrigins] = useState<Origins | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<StyledNote | null>(null);
  const [copied, setCopied] = useState("");
  const [showStyles, setShowStyles] = useState(false);
  const inFlight = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const rendered = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await vaultFetch(`/api/note/${encodeURIComponent(id)}`, { signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 404 ? "Note not found." : "Could not load the note. Reload to try again.");
        const result = await response.json();
        if (!controller.signal.aborted) { setNote(result.note); setOrigins(result.origins); }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load the note.");
      }
    }
    void load();
    return () => controller.abort();
  }, [id]);

  async function save(body: string) {
    if (!note || inFlight.current || conflict || !body.trim() || body === note.body) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await vaultFetch(`/api/note/${encodeURIComponent(id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, updatedAt: note.updatedAt }), signal: AbortSignal.timeout(15000),
      });
      if (response.status === 409) {
        const result = await response.json();
        setConflict(result.note);
        setError("This note changed. Your changes were not saved. The current note is shown below.");
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json();
      setNote(result.note);
      setEditing(false);
    } catch {
      setError("Could not confirm the save. Your text is unchanged here. Retry or reload to check the saved note.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  async function chooseStyle(style: NoteStyle) {
    if (!note || style === note.style) return;
    const previous = note.style;
    setNote({ ...note, style });
    const response = await vaultFetch(`/api/note/${encodeURIComponent(id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ style }),
    }).catch(() => null);
    if (!response?.ok) { setNote((current) => current && { ...current, style: previous }); setError("Could not change the style. Try again."); }
  }

  async function copy() {
    if (!note || !rendered.current) return;
    setCopied(await copyNote(note.title, rendered.current) ? "Copied" : "Could not copy");
    setTimeout(() => setCopied(""), 2000);
  }

  const folder = vault?.folders.find((folder) => folder.id === note?.folderId);
  const look = NOTE_STYLES[note?.style ?? "clean"];
  return <main className={noteFontVariables} style={{ maxWidth: 680, margin: "0 auto", padding: "0 16px", fontFamily: "system-ui, sans-serif", fontSize: 17, lineHeight: 1.6, background: "white", color: "#222", overflowWrap: "anywhere" }}>
    <style jsx>{`main :global(a) { color: #245bc4; }`}</style>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Link href={folder ? `/folder/${encodeURIComponent(folder.slug)}` : "/vault"}
        style={{ display: "inline-block", padding: "12px 0" }}>← {folder?.name ?? "Vault"}</Link>
      {note && !editing && <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {copied && <span role="status" style={{ fontSize: 14, color: "#555" }}>{copied}</span>}
        <button type="button" style={{ ...tool, padding: "0 12px" }} onClick={() => setShowStyles((open) => !open)}
          aria-expanded={showStyles}>Style</button>
        <button type="button" style={{ ...tool, padding: "0 12px" }} onClick={() => void copy()}>Copy</button>
      </span>}
    </div>
    {vaultError && <p role="alert">{vaultError}</p>}
    {error && <p role="alert">{error}</p>}
    {!note ? !error && <p role="status">Loading…</p> : <>
      {showStyles && !editing && <StylePicker value={note.style} onChange={(style) => void chooseStyle(style)} disabled={saving} />}
      <article style={{ fontFamily: look.font, fontSize: look.size, ["--note-heading-weight" as string]: look.headingWeight }}>
        <h1 style={{ fontSize: "2rem", lineHeight: 1.25, fontWeight: look.headingWeight }}>{note.title}</h1>
        {note.summary && isLongNote(note.body) && !editing && (
          <p style={{ background: "#f6f6f4", borderRadius: 10, padding: "10px 14px", color: "#444" }}>
            <strong>In short:</strong> {note.summary}
          </p>
        )}
        {editing ? <>
          <label htmlFor="note-body" style={{ fontFamily: "system-ui, sans-serif", fontSize: 15, color: "#555" }}>
            {conflict ? "Your unsaved text" : "Select words, then tap a format"}</label>
          <Toolbar area={area} draft={draft} setDraft={setDraft} disabled={saving || !!conflict} />
          <textarea id="note-body" ref={area} value={draft} readOnly={saving || !!conflict}
            onChange={(event) => setDraft(event.target.value)}
            style={{ display: "block", boxSizing: "border-box", width: "100%", minHeight: 320, font: "inherit", padding: 12 }} />
          <button onClick={() => void save(draft)} disabled={saving || !!conflict || !draft.trim() || draft === note.body || draft.length > 200_000}
            style={{ minHeight: 48, marginRight: 12 }}>Save</button>
          <button onClick={() => { setEditing(false); setDraft(""); }} disabled={saving} style={{ minHeight: 48 }}>Cancel</button>
          {draft.length > 200_000 && <p role="alert">Body must be at most 200,000 characters.</p>}
        </> : !conflict && <>
          <div ref={rendered}>
            <NoteBody body={note.body} disabled={saving} onToggle={(line) => void save(toggleTaskLine(note.body, line))} />
          </div>
          <button disabled={saving} onClick={() => { setDraft(note.body); setEditing(true); setShowStyles(false); setError(""); }}
            style={{ minHeight: 48, marginTop: 8, fontFamily: "system-ui, sans-serif" }}>Edit</button>
        </>}
      </article>
      {saving && <p role="status">Saving…</p>}
      {conflict && <section>
        <h2>Current saved note</h2>
        <NoteBody body={conflict.body} disabled />
        <button style={{ minHeight: 48 }} onClick={() => {
          setNote(conflict); setConflict(null); setEditing(false); setDraft(""); setError("");
        }}>Use current note{editing ? " and discard draft" : ""}</button>
      </section>}
      {origins && !editing && (origins.captures.length > 0 || origins.related.length > 0) && (
        <footer style={{ borderTop: "1px solid #e5e5e5", marginTop: 32, paddingTop: 8, fontSize: 15, color: "#444" }}>
          {origins.captures.length > 0 && <section>
            <h2 style={{ fontSize: 15, margin: "12px 0 6px", color: "#666", fontWeight: 600 }}>Where this came from</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              {origins.captures.map((capture) => (
                <li key={capture.id}>
                  <Link href={capture.kind === "meeting" ? `/meetings/${capture.id}` : `/captures/${capture.id}`} style={{ color: "inherit", textDecoration: "none", display: "block",
                    border: "1px solid #eee", borderRadius: 10, padding: "8px 12px" }}>
                    <time dateTime={capture.capturedAt} style={{ fontSize: 13, color: "#777" }}>
                      {new Date(capture.capturedAt).toLocaleString()}</time>
                    <span style={{ display: "block", whiteSpace: "pre-wrap" }}>
                      {capture.kind === "meeting" ? `Meeting: ${capture.meetingTitle || "unnamed"}`
                        : capture.body.length > 280 ? `${capture.body.slice(0, 280)}…` : capture.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>}
          {origins.related.length > 0 && <section>
            <h2 style={{ fontSize: 15, margin: "16px 0 6px", color: "#666", fontWeight: 600 }}>Linked notes</h2>
            <ul style={{ paddingLeft: 18, margin: 0 }}>
              {origins.related.map((other) => <li key={other.id}>
                <Link href={`/note/${other.id}`}>{other.title}</Link> <span style={{ color: "#888" }}>· {other.folderName}</span></li>)}
            </ul>
          </section>}
        </footer>
      )}
    </>}
  </main>;
}

export default function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <TokenGate><NoteView key={id} id={id} /></TokenGate>;
}
