"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { vaultFetch } from "@/components/vault-data";
import { CalendarIcon } from "./icons";

// B7: "Before your 2:30 call with Priya", on Today from half an hour before, with the notes that name
// the people or the subject. Checked once a minute while Today is open; silent with no calendar.
type Call = { id: string; title: string; start: string; people: string[]; notes: { id: string; title: string }[] };

export function callLine(call: Call): string {
  const time = new Date(call.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const people = call.people.length ? ` with ${call.people.slice(0, 3).join(", ")}${call.people.length > 3 ? " and others" : ""}` : "";
  return `Before your ${time} ${call.people.length ? "call" : "event"}${people}`;
}

export default function PrepCalls({ className = "", onRecord }: { className?: string; onRecord?: () => void }) {
  const [calls, setCalls] = useState<Call[]>([]);
  useEffect(() => {
    let live = true;
    async function check() {
      try {
        const response = await vaultFetch("/api/calendar/upcoming");
        if (!response.ok) return;
        const result = await response.json() as { calls: Call[] };
        if (live) setCalls(result.calls);
      } catch { /* the card is a hint, never an error */ }
    }
    void check();
    const timer = setInterval(() => void check(), 60_000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  return <>{calls.map((call) => <section key={call.id} className={`card ${className}`}>
    <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
      <CalendarIcon size={18} stroke="var(--violet)" />
      <p className="eyebrow violet">{callLine(call)}</p>
    </div>
    <p className="card-title">{call.title}</p>
    {call.notes.length ? <>
      <ul className="bullets">
        {call.notes.map((note) => <li key={note.id}><Link href={`/note/${note.id}`} style={{ color: "inherit" }}>{note.title}</Link></li>)}
      </ul>
      <p className="tiny">From {call.notes.length === 1 ? "1 note" : `${call.notes.length} notes`} that mention it</p>
    </> : <p className="small">Nothing in your spaces about it yet.</p>}
    {onRecord && <button type="button" className="link-btn text-link" style={{ alignSelf: "flex-start" }} onClick={onRecord}>Record this call</button>}
  </section>)}</>;
}
