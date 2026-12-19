"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import CapturesSwitch from "@/components/CapturesSwitch";
import { LinkIcon, PeopleIcon, ThoughtIcon } from "@/components/icons";
import { CardSkeleton, ErrorNote, PageHead } from "@/components/ui";
import { vaultFetch } from "@/components/vault-data";
import { thumbnailUrl, youTubeId } from "@/lib/links/youtube";
import type { Capture } from "@/lib/db/types";

// Everything you've said or typed, newest first, and where each went. B10.1: a list you can scan:
// grouped by day, the time in its own column, a one-line title in a bolder weight, a muted snippet.
type CaptureJSON = Omit<Capture, "capturedAt" | "createdAt" | "processedAt"> & {
  capturedAt: string; createdAt: string; processedAt: string | null;
};

const STATUS: Record<string, { label: string; tone: string }> = {
  processed: { label: "Filed", tone: "green" },
  pending: { label: "Filing soon", tone: "amber" },
  failed: { label: "Will retry", tone: "red" },
  skipped: { label: "Skipped", tone: "grey" },
};

const DAY = 86_400_000;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// Today, Yesterday, This week, then one group per month.
function groupOf(value: string, now: Date): { key: string; label: string; days: number } {
  const date = new Date(value);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY);
  if (days <= 0) return { key: "today", label: "Today", days };
  if (days === 1) return { key: "yesterday", label: "Yesterday", days };
  if (days < 7) return { key: "week", label: "This week", days };
  const month = date.toLocaleDateString(undefined, { month: "long", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
  return { key: `m-${date.getFullYear()}-${date.getMonth()}`, label: month, days };
}

function timeColumn(value: string, days: number) {
  const date = new Date(value);
  if (days <= 1) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// The first sentence (or line) as the title, the rest as the snippet. A shared video's title wins.
function split(capture: CaptureJSON): { title: string; snippet: string } {
  const body = capture.body.trim();
  const video = /^YouTube: (.+)$/m.exec(body)?.[1];
  if (video) return { title: video, snippet: body.replace(/^YouTube: .+$/m, "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim() };
  // A meeting's transcript reads better without its "Speaker 1:" labels in a one-line preview.
  const flat = (capture.kind === "meeting" ? body.replace(/\b(Speaker \d+|Me|You):\s*/g, "") : body).replace(/\s+/g, " ");
  const end = flat.search(/[.!?](\s|$)|\n/);
  const cut = end > 0 && end < 90 ? end + 1 : Math.min(flat.length, 72);
  const title = flat.slice(0, cut).trim();
  return { title: cut < flat.length && end < 0 ? `${title}…` : title, snippet: flat.slice(cut).trim() };
}

function CaptureRow({ capture, days }: { capture: CaptureJSON; days: number }) {
  const status = STATUS[capture.status] ?? STATUS.pending;
  const meeting = capture.kind === "meeting";
  const link = capture.kind === "link";
  const href = meeting ? `/meetings/${capture.id}` : `/captures/${capture.id}`;
  const { title, snippet } = split(capture);
  const video = link ? capture.body.match(/https?:\/\/[^\s<>"]+/g)?.map(youTubeId).find(Boolean) : undefined;
  const Icon = meeting ? PeopleIcon : link ? LinkIcon : ThoughtIcon;
  const action = meeting ? (capture.status === "processed" ? "Open the meeting" : "Needs names") : capture.status === "processed" ? "See where it went" : null;
  return <Link href={href} className="cap-row">
    <div className="cap-time"><time dateTime={capture.capturedAt}>{timeColumn(capture.capturedAt, days)}</time><Icon size={16} /></div>
    <div className="cap-main">
      <p className="cap-title"><span className="sr-only">{meeting ? "Meeting: " : link ? "Link: " : ""}</span><span>{title || "(empty)"}</span></p>
      {snippet && <p className="cap-snippet">{snippet}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element -- a remote thumbnail, shown as is */}
      {video && <img className="cap-thumb" src={thumbnailUrl(video)} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <p className="cap-meta"><span className={`state ${status.tone}`}>{meeting && capture.status !== "processed" ? "Waiting for names" : status.label}</span>
        {action && <><span aria-hidden="true">·</span><span className="text-link">{action}</span></>}</p>
    </div>
  </Link>;
}

function CapturesLog() {
  const [captures, setCaptures] = useState<CaptureJSON[] | null>(null);
  const [error, setError] = useState("");
  const [now] = useState(() => new Date());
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

  const groups: { key: string; label: string; items: { capture: CaptureJSON; days: number }[] }[] = [];
  for (const capture of captures ?? []) {
    const group = groupOf(capture.capturedAt, now);
    const last = groups[groups.length - 1];
    if (last?.key === group.key) last.items.push({ capture, days: group.days });
    else groups.push({ key: group.key, label: group.label, items: [{ capture, days: group.days }] });
  }

  return <main className="page">
    <PageHead title="Captures" lede="Everything you said or typed, word for word, and where it went." />
    <CapturesSwitch current="all" />
    <ErrorNote>{error}</ErrorNote>
    {!error && (captures === null ? <div className="stack" role="status" aria-label="Loading"><CardSkeleton /><CardSkeleton lines={2} /><CardSkeleton /></div>
      : captures.length === 0 ? <p className="card empty">Nothing yet. Tap the mic and say what&apos;s on your mind.</p>
      : <div className="stack stagger">{groups.map((group) => <section key={group.key} className="day-group" aria-label={group.label}>
        <h2 className="day-label">{group.label}</h2>
        <div className="card list">{group.items.map(({ capture, days }) => <CaptureRow key={capture.id} capture={capture} days={days} />)}</div>
      </section>)}</div>)}
  </main>;
}

export default function CapturesPage() {
  return <TokenGate><CapturesLog /></TokenGate>;
}
