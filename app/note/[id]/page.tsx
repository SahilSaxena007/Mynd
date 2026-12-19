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
import { ChevronLeftIcon, CopyIcon, ListIcon, PlayIcon } from "@/components/icons";
import { ErrorNote, Loading } from "@/components/ui";
import { when } from "@/components/when";

type StyledNote = NoteJSON & { style: NoteStyle };
type Origins = {
  captures: { id: string; body: string; capturedAt: string; kind: string; meetingTitle: string | null }[];
  related: { id: string; title: string; folderName: string }[];
};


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

function Toolbar({ area, draft, setDraft, disabled, styleMenu }: {
  area: React.RefObject<HTMLTextAreaElement | null>; draft: string; setDraft: (value: string) => void; disabled: boolean; styleMenu: React.ReactNode;
}) {
  function apply(change: (edit: Edit) => Edit) {
    const box = area.current;
    if (!box) return;
    const next = change({ text: draft, start: box.selectionStart, end: box.selectionEnd });
    setDraft(next.text);
    requestAnimationFrame(() => { box.focus(); box.setSelectionRange(next.start, next.end); });
  }
  const mark = (open: string, close = open) => () => apply((edit) => wrapSelection(edit, open, close));
  return <div role="toolbar" aria-label="Formatting" className="toolbar">
    <button type="button" className="tool well" disabled={disabled} onClick={() => apply(toggleHeading)} aria-label="Heading">Heading</button>
    <button type="button" className="tool" style={{ fontWeight: 800 }} disabled={disabled} onClick={mark("**")} aria-label="Bold">B</button>
    <button type="button" className="tool" style={{ fontStyle: "italic" }} disabled={disabled} onClick={mark("*")} aria-label="Italic">I</button>
    <button type="button" className="tool" style={{ textDecoration: "underline" }} disabled={disabled} onClick={mark("++")} aria-label="Underline">U</button>
    {styleMenu}
    {(Object.keys(HIGHLIGHTS) as Highlight[]).map((color) => (
      <button key={color} type="button" className="tool" disabled={disabled} aria-label={`Highlight ${color}`}
        onClick={mark(color === "yellow" ? "==" : `=={${color}}`, "==")}>
        <span style={{ display: "inline-block", width: 18, height: 18, borderRadius: 999, background: HIGHLIGHTS[color], border: "1px solid var(--line)", verticalAlign: "middle" }} />
      </button>
    ))}
    <button type="button" className="tool" disabled={disabled} onClick={() => apply(toggleBullets)} aria-label="Bullet list"><ListIcon size={20} /></button>
  </div>;
}

// "Aa Clean ▾": the five writing styles, each shown in its own face.
function StyleMenu({ value, onChange, disabled }: { value: NoteStyle; onChange: (style: NoteStyle) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [open]);
  return <div className="menu-wrap">
    <button type="button" className="tool well" aria-haspopup="true" aria-expanded={open} disabled={disabled}
      onClick={(event) => { event.stopPropagation(); setOpen(!open); }}>Aa {NOTE_STYLES[value].label} ▾</button>
    {open && <div className="menu" role="radiogroup" aria-label="Writing style" style={{ left: 0, right: "auto" }}>
      {(Object.keys(NOTE_STYLES) as NoteStyle[]).map((style) => (
        <button key={style} type="button" role="radio" aria-checked={value === style}
          onClick={() => { onChange(style); setOpen(false); }}
          style={{ fontFamily: NOTE_STYLES[style].font, fontWeight: style === "display" ? 700 : 400, fontSize: style === "handwritten" ? 22 : 17 }}>
          {NOTE_STYLES[style].label}
        </button>
      ))}
    </div>}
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
  const styleMenu = note && <StyleMenu value={note.style} onChange={(style) => void chooseStyle(style)} disabled={saving} />;
  return <main className={`page ${noteFontVariables}`}>
    <div className="note-top">
      <Link href={folder ? `/folder/${encodeURIComponent(folder.slug)}` : "/vault"} className="back">
        <ChevronLeftIcon size={18} />{folder?.name ?? "Spaces"}</Link>
      {note && !editing && <span className="row" style={{ flexWrap: "nowrap" }}>
        {copied && <span role="status" className="small">{copied}</span>}
        <button type="button" className="btn primary pill-btn small" style={{ minHeight: 36 }} onClick={() => void copy()}><CopyIcon size={16} />Copy</button>
        <button type="button" className="btn pill-btn small" style={{ minHeight: 36 }} disabled={saving}
          onClick={() => { setDraft(note.body); setEditing(true); setError(""); }}>Edit</button>
      </span>}
    </div>
    <ErrorNote>{vaultError}</ErrorNote>
    <ErrorNote>{error}</ErrorNote>
    {!note ? !error && <Loading cards={1} /> : <>
      {editing ? <Toolbar area={area} draft={draft} setDraft={setDraft} disabled={saving || !!conflict} styleMenu={styleMenu} />
        : <div className="row">{styleMenu}</div>}
      <article className="note-article" style={{ fontFamily: look.font, fontSize: look.size, ["--note-heading-weight" as string]: look.headingWeight,
        display: "flex", flexDirection: "column", gap: 12 }}>
        <p className="tiny" style={{ fontFamily: "var(--font)" }}>{folder?.name ?? "Note"} · edited {when(note.updatedAt).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}</p>
        <h1 style={{ fontFamily: note.style === "clean" ? "var(--display)" : look.font, fontSize: note.style === "handwritten" ? 34 : 27,
          letterSpacing: note.style === "clean" || note.style === "display" ? "-0.5px" : undefined, lineHeight: 1.15, fontWeight: note.style === "clean" ? 600 : look.headingWeight }}>
          {note.title}</h1>
        {note.summary && isLongNote(note.body) && !editing && (
          <div className="in-short" style={{ fontFamily: "var(--font)" }}><p className="eyebrow">In short</p><p>{note.summary}</p></div>
        )}
        {editing ? <>
          <label htmlFor="note-body" className="small" style={{ fontFamily: "var(--font)" }}>
            {conflict ? "Your unsaved text" : "Select words, then tap a format"}</label>
          <textarea id="note-body" ref={area} value={draft} readOnly={saving || !!conflict} className="textarea"
            onChange={(event) => setDraft(event.target.value)} style={{ minHeight: 320, font: "inherit" }} />
          <div className="row" style={{ fontFamily: "var(--font)" }}>
            <button className="btn primary" onClick={() => void save(draft)} disabled={saving || !!conflict || !draft.trim() || draft === note.body || draft.length > 200_000}>Save</button>
            <button className="btn" onClick={() => { setEditing(false); setDraft(""); }} disabled={saving}>Cancel</button>
          </div>
          {draft.length > 200_000 && <p role="alert" className="notice error">Body must be at most 200,000 characters.</p>}
        </> : !conflict && <div ref={rendered}>
          <NoteBody body={note.body} disabled={saving} onToggle={(line) => void save(toggleTaskLine(note.body, line))} />
        </div>}
      </article>
      {saving && <p role="status" className="small">Saving…</p>}
      {conflict && <section className="card">
        <h2 className="card-title">Current saved note</h2>
        <NoteBody body={conflict.body} disabled />
        <button className="btn" onClick={() => {
          setNote(conflict); setConflict(null); setEditing(false); setDraft(""); setError("");
        }}>Use current note{editing ? " and discard draft" : ""}</button>
      </section>}
      {origins && !editing && (origins.captures.length > 0 || origins.related.length > 0) && (
        <footer className="card" style={{ marginTop: 12 }}>
          {origins.captures.length > 0 && <>
            <p className="eyebrow" style={{ fontSize: 11 }}>Came from</p>
            {origins.captures.map((capture) => (
              <Link key={capture.id} href={capture.kind === "meeting" ? `/meetings/${capture.id}` : `/captures/${capture.id}`}
                className="row" style={{ flexWrap: "nowrap", gap: 10, color: "inherit", textDecoration: "none" }}>
                <span className="play-dot"><PlayIcon size={12} color="#fff" /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {capture.kind === "meeting" ? `Meeting: ${capture.meetingTitle || "unnamed"}` : `${capture.kind === "link" ? "Link" : "Capture"} · ${when(capture.capturedAt)}`}</span>
                  <span style={{ display: "block", fontSize: 12, color: "var(--green)" }}>Your original words are kept, untouched</span>
                </span>
              </Link>
            ))}
          </>}
          {origins.related.length > 0 && <>
            <p className="eyebrow" style={{ fontSize: 11 }}>Linked</p>
            <div className="chips">
              {origins.related.map((other) => <Link key={other.id} href={`/note/${other.id}`} className="chip" style={{ background: "var(--well)", border: 0 }}>
                {other.title} · {other.folderName}</Link>)}
            </div>
          </>}
        </footer>
      )}
    </>}
  </main>;
}

export default function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <TokenGate><NoteView key={id} id={id} /></TokenGate>;
}
