"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { vaultFetch } from "@/components/vault-data";
import { VideoThumb } from "@/components/VideoCard";
import { youTubeId } from "@/lib/links/youtube";
import { CheckCircleIcon } from "@/components/icons";
import { ErrorNote, Loading } from "@/components/ui";

// B8: where Android's Share menu lands when Mynd is installed from the browser (the web app's share
// target). Saves the link at once; the organiser files it like a thought.
type Saved = { id: string; title: string | null; channel: string | null };

function Share() {
  const [shared] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return { title: params.get("title") ?? "", text: params.get("text") ?? "", url: params.get("url") ?? "" };
  });
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    async function save() {
      try {
        const response = await vaultFetch("/api/captures/link", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...shared, device: "phone" }) });
        const body = await response.json().catch(() => ({}));
        if (!live) return;
        if (!response.ok) setError(body.error ?? "Could not save that. Try again.");
        else setSaved(body);
      } catch { if (live) setError("Can't reach the server. Try again."); }
    }
    void save();
    return () => { live = false; };
  }, [shared]);

  const id = [shared.url, ...`${shared.text} ${shared.title}`.split(/\s+/)].map((part) => youTubeId(part)).find(Boolean) ?? null;
  return <main className="page">
    {error ? <ErrorNote>{error}</ErrorNote> : !saved ? <Loading cards={1} /> : <>
      <header className="page-head" style={{ gap: 6 }}>
        <p className="row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: "var(--green)" }}><CheckCircleIcon size={20} />Saved just now</p>
        <h1 className="title" style={{ fontSize: 28 }}>Saved to Mynd</h1>
      </header>
      <section className="card">
        {id && <VideoThumb id={id} title={saved.title ?? undefined} />}
        <p><strong>{saved.title ?? "YouTube video"}</strong>{saved.channel ? ` · ${saved.channel}` : ""}</p>
        <p className="small">It gets filed with your other thoughts.</p>
      </section>
    </>}
    <div className="actions">
      <Link href="/" className="btn primary block">Done</Link>
      <Link href="/captures" className="btn ghost block">See your captures</Link>
    </div>
  </main>;
}

export default function SharePage() {
  return <TokenGate><Share /></TokenGate>;
}
