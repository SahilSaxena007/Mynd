"use client";

import { isInNativeApp } from "@/components/native-app";
import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { WELCOMED } from "@/components/first-run";
import { ChevronLeftIcon } from "@/components/icons";
import { ErrorNote, Loading, PageHead } from "@/components/ui";
import { vaultFetch } from "@/components/vault-data";
import type { Attendee, Proposal } from "@/lib/db/calendar";

// B7: connect Google Calendar, and book by saying it. "Book a call with Priya Thursday at 3" becomes
// a proposal; nothing reaches the calendar until Approve is tapped.
type ProposalJSON = Omit<Proposal, "createdAt"> & { createdAt: string };
type Status = { configured: boolean; signedInWithGoogle: boolean; connected: boolean; email: string | null };

const RESULTS: Record<string, string> = {
  connected: "Your calendar is connected.",
  cancelled: "Calendar wasn't connected: the Google screen was closed.",
  expired: "That took too long. Tap Connect again.",
  wrong_account: "Use the same Google account you sign in to Mynd with.",
  no_permission: "Google didn't give calendar access. Tap Connect again and tick the calendar box.",
  not_configured: "Google isn't set up on this server yet.",
  failed: "Connecting failed. Try again.",
};


function json(body: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

function ProposalCard({ initial, onDone }: { initial: ProposalJSON; onDone: () => void }) {
  const [proposal, setProposal] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [startLocal, setStartLocal] = useState(initial.startLocal ?? "");
  const [duration, setDuration] = useState(initial.durationMinutes);
  const [people, setPeople] = useState<Attendee[]>(initial.attendees);
  const [invite, setInvite] = useState(initial.sendInvites);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  function load(next: ProposalJSON) {
    setProposal(next); setTitle(next.title); setStartLocal(next.startLocal ?? ""); setDuration(next.durationMinutes);
    setPeople(next.attendees); setInvite(next.sendInvites);
  }

  async function act(what: string, run: () => Promise<Response>, after?: (result: { proposal?: ProposalJSON }) => void) {
    setBusy(what); setError("");
    try {
      const response = await run();
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(result.error ?? "Something went wrong. Try again."); return false; }
      after?.(result);
      return true;
    } catch {
      setError("Can't reach the server. Try again.");
      return false;
    } finally { setBusy(""); }
  }

  const withEmail = people.some((person) => person.email.trim());
  const edited = { title: title.trim(), startLocal: startLocal || null, durationMinutes: duration,
    attendees: people.map((person) => ({ name: person.name.trim(), email: person.email.trim() }))
      .filter((person) => person.name || person.email), sendInvites: invite && withEmail };

  async function approve() {
    const saved = await act("approve", () => vaultFetch(`/api/calendar/proposals/${proposal.id}`, { ...json(edited), method: "PATCH" }));
    if (!saved) return;
    await act("approve", () => vaultFetch(`/api/calendar/proposals/${proposal.id}/approve`, json({})),
      (result) => result.proposal && load(result.proposal));
  }

  if (proposal.status === "approved") {
    return <section className="card green">
      <strong>Added to your calendar ✓</strong>
      <p>{proposal.title}{proposal.sendInvites ? " · invites sent" : ""}</p>
      <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={onDone}>Done</button>
    </section>;
  }

  return <section className="card">
    <p className="small">You said: “{proposal.request}”{proposal.answer ? ` — “${proposal.answer}”` : ""}</p>
    {proposal.question && !proposal.answer && <form onSubmit={(event) => { event.preventDefault();
      void act("answer", () => vaultFetch(`/api/calendar/proposals/${proposal.id}/answer`, json({ answer })),
        (result) => { if (result.proposal) { load(result.proposal); setAnswer(""); } }); }}
      className="card amber" style={{ padding: 14, gap: 8 }}>
      <strong style={{ display: "block" }}>{proposal.question}</strong>
      <input aria-label="Your answer" className="input" value={answer} maxLength={1000} onChange={(event) => setAnswer(event.target.value)} />
      <button type="submit" className="btn primary" style={{ alignSelf: "flex-start" }} disabled={!!busy || !answer.trim()}>{busy === "answer" ? "Reading…" : "Answer"}</button>
    </form>}
    <label className="field">What
      <input className="input" value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} /></label>
    <label className="field">When ({proposal.timeZone})
      <input className="input" type="datetime-local" value={startLocal} step={300} onChange={(event) => setStartLocal(event.target.value.slice(0, 16))} /></label>
    <label className="field">How long
      <select className="select" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
        {[...new Set([15, 30, 45, 60, 90, 120, duration])].sort((a, b) => a - b).map((minutes) =>
          <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}`}</option>)}
      </select></label>
    <fieldset style={{ border: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      <legend className="field" style={{ marginBottom: 6 }}>Who</legend>
      {people.map((person, index) => <div key={index} style={{ display: "flex", gap: 6 }}>
        <input aria-label="Name" className="input" placeholder="Name" value={person.name} maxLength={80}
          onChange={(event) => setPeople(people.map((other, at) => at === index ? { ...other, name: event.target.value } : other))} />
        <input aria-label="Email" className="input" placeholder="Email (to invite)" type="email" value={person.email}
          onChange={(event) => setPeople(people.map((other, at) => at === index ? { ...other, email: event.target.value } : other))} />
        <button type="button" aria-label="Remove" className="btn" style={{ padding: "0 14px" }}
          onClick={() => setPeople(people.filter((_, at) => at !== index))}>×</button>
      </div>)}
      <button type="button" className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setPeople([...people, { name: "", email: "" }])}>
        Add someone</button>
    </fieldset>
    <label className="check" style={{ color: withEmail ? "var(--ink)" : "var(--faint)" }}>
      <input type="checkbox" checked={invite && withEmail} disabled={!withEmail} onChange={(event) => setInvite(event.target.checked)} />
      Send them an invite{withEmail ? "" : " (needs an email)"}</label>
    <ErrorNote>{error}</ErrorNote>
    <div className="row">
      <button type="button" className="btn primary"
        disabled={!!busy || !title.trim() || !startLocal} onClick={() => void approve()}>
        {busy === "approve" ? "Adding…" : "Approve and add to calendar"}</button>
      <button type="button" className="btn" disabled={!!busy}
        onClick={() => void act("dismiss", () => vaultFetch(`/api/calendar/proposals/${proposal.id}/dismiss`, json({})), onDone)}>
        Dismiss</button>
    </div>
  </section>;
}

function Calendar() {
  const [status, setStatus] = useState<Status | null>(null);
  const [proposals, setProposals] = useState<ProposalJSON[]>([]);
  const [result] = useState(() => new URLSearchParams(window.location.search).get("result") ?? "");
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  // Connected during the first run (B10): the consent screen returns here, so offer the way back.
  const [setupUnfinished] = useState(() => { try { return !window.localStorage.getItem(WELCOMED); } catch { return false; } });

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const [statusResponse, listResponse] = await Promise.all([vaultFetch("/api/calendar"), vaultFetch("/api/calendar/proposals")]);
        if (!statusResponse.ok || !listResponse.ok) throw new Error();
        const nextStatus = await statusResponse.json() as Status;
        const list = await listResponse.json() as { proposals: ProposalJSON[] };
        if (live) { setStatus(nextStatus); setProposals(list.proposals); }
      } catch { if (live) setError("Could not load your calendar. Reload to try again."); }
    }
    void load();
    return () => { live = false; };
  }, [version]);

  async function connect() {
    setBusy("connect"); setError("");
    try {
      // In the Android app the consent opens in a browser tab and comes back to the app (B2).
      const response = await vaultFetch("/api/calendar/connect", json({ app: isInNativeApp() }));
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.url) { setError(body.error ?? "Could not start. Try again."); return; }
      window.location.href = body.url;
    } catch { setError("Can't reach the server. Try again."); } finally { setBusy(""); }
  }

  async function propose() {
    setBusy("propose"); setError("");
    try {
      const response = await vaultFetch("/api/calendar/proposals",
        json({ request, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setError(body.error ?? "Could not read that. Try again."); return; }
      setProposals([body.proposal, ...proposals]);
      setRequest("");
    } catch { setError("Can't reach the server. Try again."); } finally { setBusy(""); }
  }

  async function disconnect() {
    setBusy("disconnect");
    try { await vaultFetch("/api/calendar/disconnect", json({})); setVersion(version + 1); } finally { setBusy(""); }
  }

  return <main className="page">
    <Link href="/" className="back phone-only"><ChevronLeftIcon size={18} />Today</Link>
    <PageHead title="Calendar" lede="Book things by saying them. Nothing reaches your calendar until you tap Approve." />
    {result && RESULTS[result] && <p role="status" className={`notice ${result === "connected" ? "ok" : "error"}`}>{RESULTS[result]}
      {setupUnfinished && <> <Link href="/welcome?step=spaces">Carry on setting up →</Link></>}</p>}
    <ErrorNote>{error}</ErrorNote>
    {!status ? !error && <Loading cards={1} head={false} />
      : !status.connected ? <section className="card">
        <p className="card-title">Connect Google Calendar</p>
        <p className="small">See what&apos;s coming up before each call, name meetings from who was invited, and book things by saying them.
          Mynd only adds an event when you tap Approve.</p>
        {status.signedInWithGoogle ? <button type="button" className="btn primary" style={{ alignSelf: "flex-start" }}
          disabled={!!busy || !status.configured} onClick={() => void connect()}>{busy === "connect" ? "Opening Google…" : "Connect Google Calendar"}</button>
          : <p className="notice">Sign out and sign in with Google first, then connect your calendar here.</p>}
      </section>
      : <>
        <form className="card" onSubmit={(event) => { event.preventDefault(); void propose(); }}>
          <label className="field">Book something
            <textarea className="textarea" value={request} maxLength={2000} rows={2} onChange={(event) => setRequest(event.target.value)}
              placeholder="Call with Priya Thursday at 3" /></label>
          <button type="submit" className="btn primary" style={{ alignSelf: "flex-start" }} disabled={!!busy || !request.trim()}>
            {busy === "propose" ? "Reading…" : "Propose"}</button>
        </form>
        {proposals.map((proposal) => <ProposalCard key={proposal.id} initial={proposal}
          onDone={() => setProposals(proposals.filter((other) => other.id !== proposal.id))} />)}
        <p className="small" style={{ padding: "8px" }}>Connected as {status.email}.{" "}
          <button type="button" className="link-btn" onClick={() => void disconnect()} disabled={!!busy}>Disconnect</button>
          {" · "}<a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Google account access</a></p>
      </>}
  </main>;
}

export default function CalendarPage() {
  return <TokenGate><Calendar /></TokenGate>;
}
