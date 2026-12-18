"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { vaultFetch } from "@/components/vault-data";
import { VideoThumb } from "@/components/VideoCard";
import { youTubeId } from "@/lib/links/youtube";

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
  return <main style={{ maxWidth: 520, margin: "0 auto", padding: "16px 0", fontFamily: "system-ui, sans-serif", fontSize: 17, lineHeight: 1.5 }}>
    {error ? <p role="alert">{error}</p> : !saved ? <p role="status">Saving…</p> : <>
      <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Saved to Mynd</h1>
      {id && <VideoThumb id={id} title={saved.title ?? undefined} />}
      <p style={{ margin: "8px 0 0" }}><strong>{saved.title ?? "YouTube video"}</strong>{saved.channel ? ` · ${saved.channel}` : ""}</p>
      <p style={{ color: "#555" }}>It will be filed with your other thoughts.</p>
    </>}
    <p><Link href="/">Back to Today</Link> · <Link href="/captures">Captures</Link></p>
  </main>;
}

export default function SharePage() {
  return <TokenGate><Share /></TokenGate>;
}
