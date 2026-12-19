"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { useVault, vaultFetch } from "@/components/vault-data";
import { turns, type Speakers } from "@/lib/meetings/transcript";
import type { Meeting } from "@/lib/db/meetings";
import { ChevronLeftIcon } from "@/components/icons";
import { ErrorNote, Loading, PageHead } from "@/components/ui";

type MeetingJSON = Omit<Meeting, "capturedAt"> & { capturedAt: string };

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

  return <section className="card">
    <h2 className="card-title" style={{ fontSize: 18 }}>Who was it with, and what was it about?</h2>
    <label className="field">What it was about
      <input className="input" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Deck review with Dan" />
    </label>
    {numbers.map((number) => <fieldset key={number} style={{ border: "1px solid var(--line-soft)", borderRadius: 12, margin: 0, padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 8 }}>
      <legend className="eyebrow" style={{ padding: "0 4px" }}>Speaker {number}</legend>
      <p className="small">“{firstWords(number)}…”</p>
      <div className="chips">
        {suggestions.map((name) => <button key={name} type="button" className="chip" aria-pressed={names[String(number)] === name}
          onClick={() => setNames({ ...names, [String(number)]: names[String(number)] === name ? "" : name })}>{name}</button>)}
      </div>
      <input className="input" aria-label={`Name for speaker ${number}`} value={names[String(number)] ?? ""} maxLength={60} placeholder="Or type a name"
        onChange={(event) => setNames({ ...names, [String(number)]: event.target.value })} />
    </fieldset>)}
    <ErrorNote>{error}</ErrorNote>
    <button type="button" className="btn primary" disabled={busy || !title.trim()} onClick={() => void save()}>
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
  const [view, setView] = useState<"summary" | "transcript" | "recording" | null>(null);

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

  if (error) return <main className="page"><ErrorNote>{error}</ErrorNote></main>;
  if (!data) return <main className="page"><Loading cards={2} /></main>;
  const { meeting, speakerNumbers, calendarNames = [] } = data;
  const naming = !meeting.filed && (!meeting.named || renaming);
  const tab = view ?? (meeting.summary ? "summary" : "transcript");
  // "Me" is how you name yourself; the screen says "You", as the boards do.
  const shown = (label: string) => (/^me$/i.test(label) ? "You" : label);
  const people = speakerNumbers.map((number) => shown(meeting.speakers[String(number)] || `Speaker ${number}`));
  const date = new Date(meeting.capturedAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const meName = (label: string) => /^(me|you)$/i.test(label);
  return <main className="page">
    <Link href="/meetings" className="back phone-only"><ChevronLeftIcon size={18} />Meetings</Link>
    <PageHead small kicker={`${date} · ${speakerNumbers.length} ${speakerNumbers.length === 1 ? "speaker" : "speakers"}`} title={meeting.title || "Meeting"}
      lede={!naming && speakerNumbers.length ? <>With {people.join(", ")}{!meeting.filed && <> · <button type="button" className="link-btn"
        onClick={() => setRenaming(true)}>Change</button></>}</> : undefined} />
    {naming ? <Naming meeting={meeting} numbers={speakerNumbers} calendarNames={calendarNames} onSaved={async () => { setRenaming(false); await summarize(); }} /> : <>
      <div className="segmented" role="tablist" aria-label="Meeting views">
        {(["summary", "transcript", "recording"] as const).map((value) => <button key={value} type="button" role="tab" className="segment"
          aria-selected={tab === value} onClick={() => setView(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}
      </div>
      {tab === "summary" && (meeting.summary ? <section className="card" role="tabpanel">
        <p style={{ fontSize: 15, lineHeight: 1.55 }}>{meeting.summary}</p>
      </section> : <section className="card" role="tabpanel">
        <p className="muted">No summary yet.</p>
        {!meeting.filed && <button type="button" className="btn primary" onClick={() => void summarize()}>Write the summary</button>}
      </section>)}
      {tab === "transcript" && <section className="card" role="tabpanel">
        {turns(meeting.body, meeting.speakers).map((turn, index) => <div key={index} className="turn">
          {turn.label && <p className={`who${turn.typed ? " typed" : meName(turn.label) ? "" : " other"}`}>{shown(turn.label)}</p>}
          <p>{turn.text}</p>
        </div>)}
      </section>}
      {tab === "recording" && <section className="card" role="tabpanel">
        <p className="card-title">The recording stays on your phone</p>
        <p className="small">Mynd keeps the words and who said them. Playing the audio back here comes later.</p>
      </section>}
      {meeting.summary && (meeting.decisions.length > 0 || meeting.todos.length > 0 || meeting.filed) && <section className="stack" style={{ gap: 8, padding: "0 4px" }}>
        <p className="eyebrow">{meeting.filed ? "Filed from this call" : "From this call"}</p>
        {meeting.todos.map((point, index) => <div key={`t${index}`} className="filed-row" title={`“${point.quote}”`}>
          <span>To do</span><span style={{ color: "var(--ink-2)" }}>{point.text}{point.who && !/^me$/i.test(point.who) ? ` (${point.who})` : ""}</span></div>)}
        {meeting.decisions.map((point, index) => <div key={`d${index}`} className="filed-row" title={`“${point.quote}”`}>
          <span>Decided</span><span style={{ color: "var(--ink-2)" }}>{point.text}</span></div>)}
        {meeting.filed && (meeting.noteId ? <div className="filed-row"><span>Note</span><Link href={`/note/${meeting.noteId}`}>Open the note</Link></div>
          : <p className="small">Filed.</p>)}
      </section>}
      {meeting.summary && !meeting.filed && vault && <section className="card">
        <p className="eyebrow">File it into</p>
        <div className="chips">
          {vault.folders.map((folder) => <button key={folder.id} type="button" className="chip" onClick={() => void file(folder.id)}>{folder.name}</button>)}
        </div>
      </section>}
    </>}
    {status && <p role="status" className="notice">{status}</p>}
  </main>;
}

export default function MeetingPage() {
  return <TokenGate><MeetingView /></TokenGate>;
}
