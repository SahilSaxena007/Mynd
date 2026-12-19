"use client";

import { isInNativeApp } from "@/components/native-app";
import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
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

const button: React.CSSProperties = { minHeight: 48, padding: "0 18px", font: "inherit", borderRadius: 10, cursor: "pointer" };
const field: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", minHeight: 44, font: "inherit",
  padding: "6px 10px", marginTop: 4 };
const label: React.CSSProperties = { display: "block", fontSize: 15, color: "#555", marginTop: 10 };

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
    return <section style={{ border: "1px solid #b7e1c1", background: "#effaf2", borderRadius: 12, padding: 14 }}>
      <strong>Added to your calendar ✓</strong>
      <p style={{ margin: "4px 0 0" }}>{proposal.title}{proposal.sendInvites ? " · invites sent" : ""}</p>
      <button type="button" style={{ ...button, marginTop: 8 }} onClick={onDone}>Done</button>
    </section>;
  }

  return <section style={{ border: "1px solid #e3e3e3", borderRadius: 12, padding: 14 }}>
    <p style={{ margin: 0, color: "#666", fontSize: 14 }}>You said: “{proposal.request}”{proposal.answer ? ` — “${proposal.answer}”` : ""}</p>
    {proposal.question && !proposal.answer && <form onSubmit={(event) => { event.preventDefault();
      void act("answer", () => vaultFetch(`/api/calendar/proposals/${proposal.id}/answer`, json({ answer })),
        (result) => { if (result.proposal) { load(result.proposal); setAnswer(""); } }); }}
      style={{ background: "#fff8e6", borderRadius: 10, padding: "8px 12px", marginTop: 10 }}>
      <strong style={{ display: "block" }}>{proposal.question}</strong>
      <input aria-label="Your answer" value={answer} maxLength={1000} onChange={(event) => setAnswer(event.target.value)} style={field} />
      <button type="submit" style={{ ...button, marginTop: 8 }} disabled={!!busy || !answer.trim()}>{busy === "answer" ? "Reading…" : "Answer"}</button>
    </form>}
    <label style={label}>What
      <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} style={field} /></label>
    <label style={label}>When ({proposal.timeZone})
      <input type="datetime-local" value={startLocal} step={300} onChange={(event) => setStartLocal(event.target.value.slice(0, 16))} style={field} /></label>
    <label style={label}>How long
      <select value={duration} onChange={(event) => setDuration(Number(event.target.value))} style={field}>
        {[...new Set([15, 30, 45, 60, 90, 120, duration])].sort((a, b) => a - b).map((minutes) =>
          <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}`}</option>)}
      </select></label>
    <fieldset style={{ border: "none", padding: 0, margin: "10px 0 0" }}>
      <legend style={{ fontSize: 15, color: "#555" }}>Who</legend>
      {people.map((person, index) => <div key={index} style={{ display: "flex", gap: 6, marginTop: 4 }}>
        <input aria-label="Name" placeholder="Name" value={person.name} maxLength={80} style={{ ...field, marginTop: 0 }}
          onChange={(event) => setPeople(people.map((other, at) => at === index ? { ...other, name: event.target.value } : other))} />
        <input aria-label="Email" placeholder="Email (to invite)" type="email" value={person.email} style={{ ...field, marginTop: 0 }}
          onChange={(event) => setPeople(people.map((other, at) => at === index ? { ...other, email: event.target.value } : other))} />
        <button type="button" aria-label="Remove" style={{ ...button, padding: "0 12px" }}
          onClick={() => setPeople(people.filter((_, at) => at !== index))}>×</button>
      </div>)}
      <button type="button" style={{ ...button, marginTop: 6, minHeight: 40 }} onClick={() => setPeople([...people, { name: "", email: "" }])}>
        Add someone</button>
    </fieldset>
    <label style={{ ...label, display: "flex", gap: 8, alignItems: "center", color: withEmail ? "#222" : "#999" }}>
      <input type="checkbox" checked={invite && withEmail} disabled={!withEmail} onChange={(event) => setInvite(event.target.checked)}
        style={{ width: 22, height: 22 }} />
      Send them an invite{withEmail ? "" : " (needs an email)"}</label>
    {error && <p role="alert">{error}</p>}
    <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
      <button type="button" style={{ ...button, background: "#245bc4", color: "white", border: "none" }}
        disabled={!!busy || !title.trim() || !startLocal} onClick={() => void approve()}>
        {busy === "approve" ? "Adding…" : "Approve and add to calendar"}</button>
      <button type="button" style={button} disabled={!!busy}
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

  return <main style={{ maxWidth: 680, margin: "0 auto", fontFamily: "system-ui, sans-serif", fontSize: 17, lineHeight: 1.5, color: "#222" }}>
    <p><Link href="/">← Today</Link></p>
    <h1>Calendar</h1>
    {result && RESULTS[result] && <p role="status" style={{ background: result === "connected" ? "#effaf2" : "#fff4f2",
      borderRadius: 10, padding: "8px 12px" }}>{RESULTS[result]}</p>}
    {error && <p role="alert">{error}</p>}
    {!status ? !error && <p role="status">Loading…</p>
      : !status.connected ? <section>
        <p>Connect Google Calendar to see what&apos;s coming up before each call, name meetings from who was invited,
          and book things by saying them. Mynd only adds an event when you tap Approve.</p>
        {status.signedInWithGoogle ? <button type="button" style={{ ...button, background: "#245bc4", color: "white", border: "none" }}
          disabled={!!busy || !status.configured} onClick={() => void connect()}>{busy === "connect" ? "Opening Google…" : "Connect Google Calendar"}</button>
          : <p style={{ color: "#555" }}>Sign out and sign in with Google first, then connect your calendar here.</p>}
      </section>
      : <>
        <form onSubmit={(event) => { event.preventDefault(); void propose(); }}>
          <label style={{ ...label, marginTop: 0 }}>Book something
            <textarea value={request} maxLength={2000} rows={2} onChange={(event) => setRequest(event.target.value)}
              placeholder="Call with Priya Thursday at 3" style={{ ...field, resize: "vertical" }} /></label>
          <button type="submit" style={{ ...button, marginTop: 8 }} disabled={!!busy || !request.trim()}>
            {busy === "propose" ? "Reading…" : "Propose"}</button>
        </form>
        <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
          {proposals.map((proposal) => <ProposalCard key={proposal.id} initial={proposal}
            onDone={() => setProposals(proposals.filter((other) => other.id !== proposal.id))} />)}
        </div>
        <p style={{ marginTop: 32, fontSize: 15, color: "#555" }}>Connected as {status.email}.{" "}
          <button type="button" onClick={() => void disconnect()} disabled={!!busy}
            style={{ font: "inherit", background: "none", border: "none", color: "#245bc4", cursor: "pointer", padding: 0 }}>Disconnect</button>
          {" · "}<a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Google account access</a></p>
      </>}
  </main>;
}

export default function CalendarPage() {
  return <TokenGate><Calendar /></TokenGate>;
}
