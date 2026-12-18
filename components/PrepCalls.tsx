"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { vaultFetch } from "@/components/vault-data";

// B7: "Before your 2:30 call with Priya", on Today from half an hour before, with the notes that name
// the people or the subject. Checked once a minute while Today is open; silent with no calendar.
type Call = { id: string; title: string; start: string; people: string[]; notes: { id: string; title: string }[] };

const card: React.CSSProperties = { border: "1px solid #c9dafc", background: "#eaf1ff", borderRadius: 12, padding: "12px 14px", marginTop: 12 };

export function callLine(call: Call): string {
  const time = new Date(call.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const people = call.people.length ? ` with ${call.people.slice(0, 3).join(", ")}${call.people.length > 3 ? " and others" : ""}` : "";
  return `Before your ${time} ${call.people.length ? "call" : "event"}${people}`;
}

export default function PrepCalls() {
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
  return <>{calls.map((call) => <section key={call.id} style={card}>
    <strong style={{ display: "block" }}>{callLine(call)}</strong>
    <span style={{ display: "block", fontSize: 14, color: "#444" }}>{call.title}</span>
    {call.notes.length ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
      {call.notes.map((note) => <li key={note.id}><Link href={`/note/${note.id}`}>{note.title}</Link></li>)}
    </ul> : <span style={{ display: "block", fontSize: 14, color: "#555", marginTop: 4 }}>Nothing in your vault about it yet.</span>}
  </section>)}</>;
}
