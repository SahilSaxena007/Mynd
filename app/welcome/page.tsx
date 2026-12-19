"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import TokenGate from "@/components/TokenGate";
import { useCapture } from "@/components/CaptureSheet";
import { isInNativeApp } from "@/components/native-app";
import { forgetVault, useVault, vaultFetch, type VaultJSON } from "@/components/vault-data";
import { folderColor, noteCounts, orderSpaces, spaceBlurb, SPACE_COLORS } from "@/components/folder-colors";
import { CalendarIcon, MicIcon } from "@/components/icons";
import { ErrorNote, Loading, PageHead } from "@/components/ui";
import { WELCOMED } from "@/components/first-run";

// B10: the first run. Connect Google Calendar, approve (or rename) the spaces Mynd will file into,
// then a first hold-to-talk. Shown once per device, when the vault is still empty.
type Step = "calendar" | "spaces" | "talk";
type Status = { configured: boolean; signedInWithGoogle: boolean; connected: boolean; email: string | null };
type Folder = VaultJSON["folders"][number];

function done() {
  try { window.localStorage.setItem(WELCOMED, "1"); } catch { /* shown again next time; harmless */ }
}

function Dots({ step }: { step: Step }) {
  const steps: Step[] = ["calendar", "spaces", "talk"];
  return <div className="row" aria-label={`Step ${steps.indexOf(step) + 1} of 3`} style={{ gap: 6, padding: "0 8px" }}>
    {steps.map((value) => <span key={value} style={{ width: value === step ? 22 : 8, height: 8, borderRadius: 4,
      background: value === step ? "var(--violet)" : "var(--line)", transition: "width .2s" }} />)}
  </div>;
}

function CalendarStep({ next }: { next: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    vaultFetch("/api/calendar").then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json() as Status;
      if (live) setStatus(result);
    }).catch(() => { if (live) setStatus({ configured: false, signedInWithGoogle: false, connected: false, email: null }); });
    return () => { live = false; };
  }, []);
  async function connect() {
    setBusy(true); setError("");
    try {
      const response = await vaultFetch("/api/calendar/connect", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ app: isInNativeApp() }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.url) { setError(body.error ?? "Could not start. Try again."); return; }
      window.location.href = body.url;
    } catch { setError("Can't reach Mynd. Try again."); } finally { setBusy(false); }
  }
  return <>
    <PageHead kicker="Welcome to Mynd" title="First, your calendar"
      lede="Mynd reads what's coming up, so the right notes are in front of you before each call, and meetings get named from who was invited." />
    <section className="card">
      <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}><CalendarIcon size={20} stroke="var(--violet)" />
        <p className="card-title">Google Calendar</p></div>
      {!status ? <span className="skeleton line" style={{ width: "60%" }} /> : status.connected
        ? <p className="notice ok">Connected{status.email ? ` as ${status.email}` : ""}.</p>
        : <p className="small">Read-only until you say otherwise: Mynd only adds an event when you tap Approve.</p>}
      <ErrorNote>{error}</ErrorNote>
      {status && !status.connected && !status.signedInWithGoogle && <p className="small">You signed in with an access token, so connect the calendar later from Calendar, after signing in with Google.</p>}
    </section>
    <div className="actions">
      {status?.connected ? <button type="button" className="btn primary block" onClick={next}>Next</button> : <>
        <button type="button" className="btn primary block" disabled={!status || busy || !status.signedInWithGoogle || !status.configured}
          onClick={() => void connect()}>{busy ? "Opening Google…" : "Connect Google Calendar"}</button>
        <button type="button" className="btn ghost block" onClick={next}>Not now</button>
      </>}
    </div>
  </>;
}

function SpaceEditor({ folder, onSaved }: { folder: Folder; onSaved: (folder: Folder) => void }) {
  const [name, setName] = useState(folder.name);
  const [color, setColor] = useState(folderColor(folder));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = name.trim() !== folder.name || color !== folderColor(folder);
  async function save() {
    setBusy(true); setError("");
    try {
      const response = await vaultFetch(`/api/folders/${folder.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), color }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setError(body.error ?? "Couldn't save. Try again."); return; }
      forgetVault();
      onSaved(body.folder);
    } catch { setError("Can't reach Mynd. Try again."); } finally { setBusy(false); }
  }
  return <div className="list-row">
    <div className="row" style={{ flexWrap: "nowrap" }}>
      <input className="input" aria-label={`Name for ${folder.name}`} value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
      <button type="button" className="btn small" disabled={busy || !changed || !name.trim()} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
    </div>
    <div className="row" role="radiogroup" aria-label={`Colour for ${folder.name}`} style={{ gap: 6 }}>
      {SPACE_COLORS.map((value) => <button key={value} type="button" role="radio" aria-checked={color === value} aria-label={value}
        onClick={() => setColor(value)} style={{ width: 28, height: 28, borderRadius: 8, background: value, cursor: "pointer",
          border: color === value ? "3px solid var(--ink)" : "3px solid transparent" }} />)}
    </div>
    <ErrorNote>{error}</ErrorNote>
  </div>;
}

function SpacesStep({ next }: { next: () => void }) {
  const { vault, error, setVault } = useVault();
  const [editing, setEditing] = useState(false);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!vault) return <Loading cards={1} />;
  const counts = noteCounts(vault.notes);
  return <>
    <PageHead kicker="Everything you say gets filed into one of these" title="Here's what your mind looks like" />
    <section className="card list">
      {orderSpaces(vault.folders, counts).map((folder) => editing
        ? <SpaceEditor key={folder.id} folder={folder} onSaved={(saved) => setVault((current) => current && {
          ...current, folders: current.folders.map((entry) => entry.id === saved.id ? { ...saved, createdAt: entry.createdAt } : entry) })} />
        : <div key={folder.id} className="list-row split">
          <span className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start", gap: 12 }}>
            <span className="swatch" style={{ background: folderColor(folder), marginTop: 6 }} />
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span className="list-title">{folder.name}</span>
              {spaceBlurb(folder.description) && <span className="small">{spaceBlurb(folder.description)}</span>}
            </span>
          </span>
          <span className="strong" style={{ fontSize: 14, color: "var(--ink-3)" }}>{counts.get(folder.id) ?? 0}</span>
        </div>)}
    </section>
    <p className="small" style={{ padding: "0 8px" }}>Renaming a space keeps everything in it, and where new things go.</p>
    <div className="actions">
      <button type="button" className="btn primary block" onClick={next}>{editing ? "Done" : "Looks right, use this"}</button>
      {!editing && <button type="button" className="btn ghost block" onClick={() => setEditing(true)}>Rename or recolour a space</button>}
    </div>
  </>;
}

function TalkStep() {
  const router = useRouter();
  const { open } = useCapture();
  return <>
    <PageHead kicker="Last step" title="Now say something"
      lede="Tap the mic and say what's on your mind: a to-do, an idea, who you're calling tomorrow. Mynd splits it up and files each part." />
    <section className="card violet" style={{ alignItems: "center", textAlign: "center", padding: 28 }}>
      <button type="button" className="mic-button" style={{ margin: 0, width: 72, height: 72, borderRadius: 36 }} aria-label="Start talking"
        onClick={() => { done(); open(); }}><MicIcon size={28} /></button>
      <p className="small" style={{ color: "var(--violet-ink)" }}>Try: “Call the landlord about the boiler before Friday, and a post idea: nobody presses play on a voice note twice.”</p>
    </section>
    <div className="actions">
      <button type="button" className="btn primary block" onClick={() => { done(); open(); }}>Start talking</button>
      <button type="button" className="btn ghost block" onClick={() => { done(); router.replace("/"); }}>Skip for now</button>
    </div>
  </>;
}

function Welcome() {
  const [step, setStep] = useState<Step>("calendar");
  useEffect(() => {
    // Back from Google's consent screen (or a reload): carry on where it was.
    const saved = new URLSearchParams(window.location.search).get("step");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved === "spaces" || saved === "talk") setStep(saved);
  }, []);
  function go(next: Step) {
    setStep(next);
    window.history.replaceState(null, "", `/welcome?step=${next}`);
  }
  return <main className="page bare" style={{ minHeight: "100dvh" }}>
    <div className="spread"><Dots step={step} /><Link href="/" className="small" onClick={done}>Skip setup</Link></div>
    {step === "calendar" ? <CalendarStep next={() => go("spaces")} /> : step === "spaces" ? <SpacesStep next={() => go("talk")} /> : <TalkStep />}
  </main>;
}

export default function WelcomePage() {
  return <TokenGate><Welcome /></TokenGate>;
}
