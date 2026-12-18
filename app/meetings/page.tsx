"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { vaultFetch } from "@/components/vault-data";

type Item = { id: string; capturedAt: string; title: string; named: boolean; summarized: boolean; filed: boolean; noteId: string | null };

function Meetings() {
  const [meetings, setMeetings] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const response = await vaultFetch("/api/meetings");
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (live) setMeetings(result.meetings);
      } catch { if (live) setError("Could not load meetings. Reload to try again."); }
    }
    void load();
    return () => { live = false; };
  }, []);
  return <main style={{ maxWidth: 680, margin: "0 auto", fontFamily: "system-ui, sans-serif", fontSize: 17, lineHeight: 1.5 }}>
    <h1>Meetings</h1>
    {error ? <p role="alert">{error}</p> : !meetings ? <p role="status">Loading…</p>
      : !meetings.length ? <p>No meetings yet. On the phone, hold the mic and switch to Meeting.</p>
      : <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
        {meetings.map((meeting) => <li key={meeting.id}>
          <Link href={`/meetings/${meeting.id}`} style={{ display: "block", border: "1px solid #e3e3e3", borderRadius: 12,
            padding: "10px 14px", color: "inherit", textDecoration: "none" }}>
            <time dateTime={meeting.capturedAt} style={{ fontSize: 13, color: "#777" }}>{new Date(meeting.capturedAt).toLocaleString()}</time>
            <strong style={{ display: "block" }}>{meeting.title || "Unnamed meeting"}</strong>
            <span style={{ fontSize: 14, color: meeting.filed ? "#287a35" : "#866000" }}>
              {meeting.filed ? "Filed" : !meeting.named ? "Who was it with?" : !meeting.summarized ? "Summary not written yet" : "Ready to file"}</span>
          </Link>
        </li>)}
      </ul>}
  </main>;
}

export default function MeetingsPage() {
  return <TokenGate><Meetings /></TokenGate>;
}
