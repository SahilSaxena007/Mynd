"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CaptureVideo } from "@/components/VideoCard";
import TokenGate from "@/components/TokenGate";
import CapturesSwitch from "@/components/CapturesSwitch";
import { CardSkeleton, ErrorNote, PageHead } from "@/components/ui";
import { vaultFetch } from "@/components/vault-data";
import type { Capture } from "@/lib/db/types";
import { when } from "@/components/when";

// Everything you've said or typed, newest first, and where each went.
type CaptureJSON = Omit<Capture, "capturedAt" | "createdAt" | "processedAt"> & {
  capturedAt: string; createdAt: string; processedAt: string | null;
};

const STATUS: Record<string, { label: string; tone: string }> = {
  processed: { label: "Filed", tone: "green" },
  pending: { label: "Filing soon", tone: "amber" },
  failed: { label: "Will retry", tone: "red" },
  skipped: { label: "Skipped", tone: "grey" },
};

function CapturesLog() {
  const [captures, setCaptures] = useState<CaptureJSON[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await vaultFetch("/api/captures", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setCaptures(result.captures);
      } catch {
        if (!controller.signal.aborted) setError("Could not load captures. Reload to try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, []);
  return <main className="page">
    <PageHead title="Captures" lede="Everything you said or typed, word for word, and where it went." />
    <CapturesSwitch current="all" />
    <ErrorNote>{error}</ErrorNote>
    {!error && (captures === null ? <div className="stack" role="status" aria-label="Loading"><CardSkeleton /><CardSkeleton lines={2} /><CardSkeleton /></div>
      : captures.length === 0 ? <p className="card empty">Nothing yet. Tap the mic and say what&apos;s on your mind.</p>
      : <div className="stack">{captures.map((capture) => {
        const status = STATUS[capture.status] ?? STATUS.pending;
        const meeting = capture.kind === "meeting";
        const href = meeting ? `/meetings/${capture.id}` : `/captures/${capture.id}`;
        return <article key={capture.id} className="card">
          <div className="spread">
            <time dateTime={capture.capturedAt} className="small">{meeting ? "Meeting · " : capture.kind === "link" ? "Link · " : ""}{when(capture.capturedAt)}</time>
            <span className={`pill ${status.tone}`}>{status.label}</span>
          </div>
          <Link href={href} style={{ color: "inherit", textDecoration: "none", whiteSpace: "pre-wrap", display: "-webkit-box", WebkitLineClamp: 4,
            WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 15, lineHeight: 1.5 }}>{capture.body}</Link>
          <CaptureVideo body={capture.body} />
          <Link href={href} className="text-link">{meeting ? (capture.status === "processed" ? "Open the meeting" : "Name this meeting")
            : capture.status === "processed" ? "See where it went" : "Open"}</Link>
        </article>;
      })}</div>)}
  </main>;
}

export default function CapturesPage() {
  return <TokenGate><CapturesLog /></TokenGate>;
}
