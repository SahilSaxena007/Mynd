"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { useVault, vaultFetch } from "@/components/vault-data";
import { turns, type Speakers } from "@/lib/meetings/transcript";
import type { Meeting } from "@/lib/db/meetings";

type MeetingJSON = Omit<Meeting, "capturedAt"> & { capturedAt: string };

const chip = (active: boolean): React.CSSProperties => ({ minHeight: 40, padding: "6px 12px", borderRadius: 20, font: "inherit",
  fontSize: 15, cursor: "pointer", border: `1px solid ${active ? "#245bc4" : "#ccc"}`, background: active ? "#eaf1ff" : "#fff", color: "#222" });
const button: React.CSSProperties = { minHeight: 48, padding: "0 18px", font: "inherit", borderRadius: 10, cursor: "pointer" };

async function fetchMeeting(id: string): Promise<{ meeting: MeetingJSON; speakerNumbers: number[]; calendarNames?: string[] }> {
  const response = await vaultFetch(`/api/meetings/${id}`);
  if (response.status === 404) throw new Error("That meeting isn't in your vault.");
  if (!response.ok) throw new Error("Could not load the meeting. Reload to try again.");
  return response.json();
}

function Naming({ meeting, numbers, calendarNames, onSaved }: {
  meeting: MeetingJSON; numbers: number[]; calendarNames: string[]; onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(meeting.title);
  const [names, setNames] = useState<Speakers>(meeting.speakers);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstWords = (speaker: number) => turns(meeting.body, {}).find((turn) => turn.speaker === speaker)?.text.slice(0, 90) ?? "";
  // "Me", then the people on the calendar event at the time (B7), then names used before.
  const suggestions = [...new Set(["Me", ...calendarNames, ...meeting.knownNames])];

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await vaultFetch(`/api/meetings/${meeting.id}`, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, speakers: names }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error ?? "Could not save. Try again."); return; }
      await onSaved();
    } finally { setBusy(false); }
  }

  return <section>
    <h2 style={{ fontSize: 20 }}>Who was it with, and what was it about?</h2>
    <label style={{ display: "block", fontSize: 15, color: "#555" }}>What it was about
      <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Deck review with Dan"
        style={{ display: "block", width: "100%", boxSizing: "border-box", minHeight: 44, font: "inherit", padding: "6px 10px", marginTop: 4 }} />
    </label>
    {numbers.map((number) => <fieldset key={number} style={{ border: "1px solid #eee", borderRadius: 12, margin: "12px 0", padding: "8px 12px" }}>
      <legend style={{ fontSize: 15, color: "#555" }}>Speaker {number}</legend>
      <p style={{ margin: "0 0 8px", color: "#666", fontSize: 14 }}>“{firstWords(number)}…”</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
        {suggestions.map((name) => <button key={name} type="button" style={chip(names[String(number)] === name)}
          onClick={() => setNames({ ...names, [String(number)]: names[String(number)] === name ? "" : name })}>{name}</button>)}
      </div>
      <input aria-label={`Name for speaker ${number}`} value={names[String(number)] ?? ""} maxLength={60} placeholder="Or type a name"
        onChange={(event) => setNames({ ...names, [String(number)]: event.target.value })}
        style={{ width: "100%", boxSizing: "border-box", minHeight: 40, font: "inherit", padding: "4px 10px" }} />
    </fieldset>)}
    {error && <p role="alert">{error}</p>}
    <button type="button" style={button} disabled={busy || !title.trim()} onClick={() => void save()}>
      {busy ? "Saving…" : "Save and write the summary"}</button>
  </section>;
}

function MeetingView() {
  const { id } = useParams<{ id: string }>();
  const { vault } = useVault();
  const [data, setData] = useState<{ meeting: MeetingJSON; speakerNumbers: number[]; calendarNames?: string[] } | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    let live = true;
    fetchMeeting(id).then((next) => { if (live) setData(next); }, (caught: Error) => { if (live) setError(caught.message); });
    return () => { live = false; };
  }, [id]);

  async function summarize() {
    setStatus("Writing the summary…");
    const response = await vaultFetch(`/api/meetings/${id}/summary`, { method: "POST" });
    const result = await response.json().catch(() => ({}));
    setStatus(response.ok ? "" : result.error ?? "Could not write the summary. Try again.");
    setData(await fetchMeeting(id));
  }

  async function file(folderId: string) {
    if (!data) return;
    setStatus("Filing…");
    const date = new Date(data.meeting.capturedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    const response = await vaultFetch(`/api/meetings/${id}/file`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId, date }) });
    const result = await response.json().catch(() => ({}));
    setStatus(response.ok ? "Filed." : result.error ?? "Could not file it. Try again.");
    setData(await fetchMeeting(id));
  }

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading…</p>;
  const { meeting, speakerNumbers, calendarNames = [] } = data;
  const naming = !meeting.filed && (!meeting.named || renaming);
  return <main style={{ maxWidth: 680, margin: "0 auto", fontFamily: "system-ui, sans-serif", fontSize: 17, lineHeight: 1.55, overflowWrap: "anywhere" }}>
    <p><Link href="/meetings">← Meetings</Link></p>
    <time dateTime={meeting.capturedAt} style={{ color: "#666" }}>{new Date(meeting.capturedAt).toLocaleString()}</time>
    <h1 style={{ margin: "4px 0 12px", lineHeight: 1.25 }}>{meeting.title || "Meeting"}</h1>
    {naming ? <Naming meeting={meeting} numbers={speakerNumbers} calendarNames={calendarNames} onSaved={async () => { setRenaming(false); await summarize(); }} /> : <>
      <p style={{ color: "#555", margin: 0 }}>With {speakerNumbers.length
        ? speakerNumbers.map((number) => meeting.speakers[String(number)] || `Speaker ${number}`).join(", ") : "no one recorded"}
        {!meeting.filed && <> · <button type="button" onClick={() => setRenaming(true)} style={{ background: "none", border: 0, padding: 0,
          color: "#245bc4", textDecoration: "underline", font: "inherit", cursor: "pointer" }}>Change</button></>}</p>
      {meeting.summary ? <>
        <h2 style={{ fontSize: 18, marginBottom: 4 }}>Summary</h2>
        <p style={{ marginTop: 0 }}>{meeting.summary}</p>
        {meeting.decisions.length > 0 && <><h2 style={{ fontSize: 18, marginBottom: 4 }}>Decisions</h2>
          <ul>{meeting.decisions.map((point, index) => <li key={index} title={`“${point.quote}”`}>{point.text}</li>)}</ul></>}
        {meeting.todos.length > 0 && <><h2 style={{ fontSize: 18, marginBottom: 4 }}>To-dos</h2>
          <ul>{meeting.todos.map((point, index) => <li key={index} title={`“${point.quote}”`}>{point.text}{point.who ? ` (${point.who})` : ""}</li>)}</ul></>}
        {meeting.filed ? (meeting.noteId ? <p><Link href={`/note/${meeting.noteId}`}>Filed: open the note →</Link></p> : <p>Filed.</p>)
          : vault && <section>
            <h2 style={{ fontSize: 18, marginBottom: 6 }}>File it into</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {vault.folders.map((folder) => <button key={folder.id} type="button" style={chip(false)} onClick={() => void file(folder.id)}>{folder.name}</button>)}
            </div>
          </section>}
      </> : !meeting.filed && <p><button type="button" style={button} onClick={() => void summarize()}>Write the summary</button></p>}
    </>}
    {status && <p role="status">{status}</p>}
    <details style={{ marginTop: 24 }} open={naming}>
      <summary>Transcript</summary>
      {turns(meeting.body, meeting.speakers).map((turn, index) => <p key={index} style={{ margin: "8px 0" }}>
        {turn.label && <strong style={{ color: turn.typed ? "#866000" : "#333" }}>{turn.label}: </strong>}{turn.text}</p>)}
      <p style={{ fontSize: 14, color: "#777" }}>The recording itself stays on your phone for now.</p>
    </details>
  </main>;
}

export default function MeetingPage() {
  return <TokenGate><MeetingView /></TokenGate>;
}
