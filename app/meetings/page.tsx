"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import CapturesSwitch from "@/components/CapturesSwitch";
import { useCapture } from "@/components/CaptureSheet";
import { CardSkeleton, ErrorNote, PageHead } from "@/components/ui";
import { vaultFetch } from "@/components/vault-data";
import { when } from "@/components/when";

type Item = { id: string; capturedAt: string; title: string; named: boolean; summarized: boolean; filed: boolean; noteId: string | null };

function Meetings() {
  const { open } = useCapture();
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
  return <main className="page">
    <PageHead title="Captures" lede="Calls and meetings: who said what, and what came of it." />
    <CapturesSwitch current="meetings" />
    <ErrorNote>{error}</ErrorNote>
    {!error && (!meetings ? <div className="stack" role="status" aria-label="Loading"><CardSkeleton lines={2} /><CardSkeleton lines={2} /></div>
      : !meetings.length ? <div className="card empty">No meetings yet.
        <button type="button" className="btn primary" style={{ marginTop: 12 }} onClick={() => open("meeting")}>Record a meeting</button></div>
      : <section className="card list">
        {meetings.map((meeting) => <Link key={meeting.id} href={`/meetings/${meeting.id}`} className="list-row">
          <span className="spread"><span className="small">{when(meeting.capturedAt)}</span>
            <span className={`pill ${meeting.filed ? "green" : "amber"}`}>{meeting.filed ? "Filed" : !meeting.named ? "Who was it with?"
              : !meeting.summarized ? "Summary to write" : "Ready to file"}</span></span>
          <span className="list-title">{meeting.title || "Unnamed meeting"}</span>
        </Link>)}
      </section>)}
  </main>;
}

export default function MeetingsPage() {
  return <TokenGate><Meetings /></TokenGate>;
}
