"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { clearDraft, setDraft, useDraft } from "./draft";
import { vaultFetch } from "./vault-data";
import { canRecord, startRecorder, type Recorder } from "./recorder";

// B10: "Talk or type" (desktop) and the centre hold-to-talk tab (phone browser) open this sheet. It
// starts listening at once; what is typed while it listens is kept beside the recording, as in the
// phone app. Without a microphone it is a plain typed capture. Nothing is cleared until the server
// confirms the capture (the typed draft survives reloads; the recording survives a failed upload).
export type CaptureMode = "thought" | "meeting";
type Filed = { id: string; mode: CaptureMode };

const CaptureContext = createContext<{ open(mode?: CaptureMode): void }>({ open: () => {} });
export const useCapture = () => useContext(CaptureContext);
export const CaptureProvider = CaptureContext.Provider;

function clock(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

type Phase = "starting" | "listening" | "paused" | "typing" | "sending";

export function CapturePanel({ initialMode = "thought", onFiled, onClose }: {
  initialMode?: CaptureMode; onFiled: (filed: Filed) => void; onClose?: () => void;
}) {
  const draft = useDraft();
  const [mode, setMode] = useState<CaptureMode>(initialMode);
  const [phase, setPhase] = useState<Phase>(() => (canRecord() ? "starting" : "typing"));
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [typed, setTyped] = useState<{ at: number; text: string }[]>([]);
  const [line, setLine] = useState("");
  const [error, setError] = useState("");
  const [micNote, setMicNote] = useState(canRecord() ? "" : "This browser can't record. Type it instead.");
  const recorder = useRef<Recorder | null>(null);
  const recording = useRef<Blob | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const sending = useRef(false);
  // Mirrors of the refs for rendering: is the mic live, and is a finished recording waiting to send.
  const [live, setLive] = useState(false);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (phase !== "starting") return;
    let cancelled = false;
    startRecorder().then((started) => {
      if (cancelled) { started.cancel(); return; }
      recorder.current = started;
      setLive(true);
      setPhase("listening");
    }, () => {
      if (cancelled) return;
      setMicNote("The microphone is off for this site. Type it instead, or allow the mic and open this again.");
      setPhase("typing");
    });
    return () => { cancelled = true; };
  }, [phase]);

  useEffect(() => () => recorder.current?.cancel(), []);

  useEffect(() => {
    if (phase !== "listening" && phase !== "paused") return;
    const timer = window.setInterval(() => {
      if (!recorder.current) return;
      setSeconds(recorder.current.seconds());
      setLevel(recorder.current.level());
    }, 120);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => { if (phase === "typing") area.current?.focus(); }, [phase]);

  const recordingActive = live || held;

  function addTyped() {
    const text = line.trim();
    if (!text) return;
    setTyped((current) => [...current, { at: recorder.current?.seconds() ?? seconds, text }]);
    setLine("");
  }

  function typedKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") { event.preventDefault(); addTyped(); }
  }

  const file = useCallback(async () => {
    if (sending.current) return;
    setError("");
    if (recorder.current || recording.current) {
      const notes = line.trim() ? [...typed, { at: recorder.current?.seconds() ?? seconds, text: line.trim() }] : typed;
      if (!recording.current) {
        recording.current = recorder.current!.stop();
        recorder.current = null;
        setLive(false);
        setHeld(true);
      }
      setTyped(notes);
      setLine("");
      sending.current = true;
      setPhase("sending");
      try {
        const form = new FormData();
        form.append("audio", recording.current, "capture.wav");
        form.append("mode", mode);
        form.append("typed", JSON.stringify(notes));
        const response = await vaultFetch("/api/capture/audio", { method: "POST", body: form });
        const result = await response.json().catch(() => ({}));
        if (response.status === 429) throw new Error("Mynd can't write up recordings right now. Your recording is still here; try again later.");
        if (!response.ok) throw new Error(result.error ?? "Couldn't file it. Your recording is still here; try again.");
        recording.current = null;
        setHeld(false);
        onFiled({ id: result.id, mode });
      } catch (caught) {
        setError(caught instanceof Error && caught.message !== "Failed to fetch" ? caught.message : "Can't reach Mynd. Your recording is still here; try again.");
        setPhase("paused");
      } finally { sending.current = false; }
      return;
    }
    if (!draft.trim()) return;
    sending.current = true;
    setPhase("sending");
    try {
      const response = await vaultFetch("/api/capture", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: draft, device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "phone" : "laptop" }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Couldn't file it. Your words are still here; try again.");
      clearDraft();
      onFiled({ id: result.id, mode: "thought" });
    } catch (caught) {
      setError(caught instanceof Error && caught.message !== "Failed to fetch" ? caught.message : "Can't reach Mynd. Your words are still here; try again.");
      setPhase("typing");
    } finally { sending.current = false; }
  }, [draft, line, mode, onFiled, seconds, typed]);

  function togglePause() {
    if (!recorder.current) return;
    if (phase === "listening") { recorder.current.pause(); setPhase("paused"); }
    else if (phase === "paused") { recorder.current.resume(); setPhase("listening"); }
  }

  function switchToTyping() {
    recorder.current?.cancel();
    recorder.current = null;
    recording.current = null;
    setLive(false);
    setHeld(false);
    if (typed.length) setDraft([draft, ...typed.map((note) => note.text)].filter(Boolean).join("\n"));
    setTyped([]);
    setMode("thought");
    setPhase("typing");
  }

  const bars = [0.5, 0.8, 1, 0.8, 0.5];
  const canFile = phase !== "sending" && phase !== "starting" && (recordingActive || draft.trim().length > 0);
  return <>
    <div className="segmented light" role="group" aria-label="What is this">
      {(["thought", "meeting"] as const).map((value) => <button key={value} type="button" className="segment"
        aria-pressed={mode === value} disabled={phase === "sending" || (value === "meeting" && phase === "typing")}
        onClick={() => setMode(value)}>{value === "thought" ? "Thought" : "Meeting"}</button>)}
    </div>

    {recordingActive || phase === "starting" ? <>
      <div className="listening" role="status">
        <span className={`rec-dot${phase === "listening" && live ? "" : " paused"}`} aria-hidden="true" />
        <span className="strong">{phase === "starting" ? "Starting the mic…" : phase === "sending" ? "Filing…" : !live ? "Not filed yet" : phase === "paused" ? "Paused" : "Listening"}
          {phase !== "starting" && ` · ${clock(seconds)}`}</span>
        <span className="small" style={{ marginLeft: "auto" }}>{mode === "meeting" ? "Everyone in the room is heard" : "Keep this tab open"}</span>
      </div>
      <div className="said" aria-live="polite">
        <div className="level" aria-hidden="true">
          {bars.map((weight, index) => <span key={index} style={{ height: `${Math.max(4, Math.round(level * weight * 28))}px` }} />)}
        </div>
        <p className="muted" style={{ fontSize: 16 }}>Say it the way it comes. Mynd writes it up when you tap Done{mode === "meeting" ? ", with who said what" : ""}.</p>
        {typed.map((note, index) => <p key={index} className="typed-note">Typed: {note.text}</p>)}
      </div>
      <label className="capture-input">
        <span className="sr-only">Type while it listens</span>
        <input value={line} onChange={(event) => setLine(event.target.value)} onKeyDown={typedKey} maxLength={2000}
          placeholder="Type while it listens… (Enter to add)" disabled={phase === "sending"} />
      </label>
    </> : <>
      {micNote && <p className="small">{micNote}</p>}
      <label className="capture-input" style={{ flex: 1, alignItems: "stretch" }}>
        <span className="sr-only">Type a thought</span>
        <textarea ref={area} value={draft} onChange={(event) => setDraft(event.target.value)} readOnly={phase === "sending"}
          placeholder="Type a thought, a to-do, an idea…" style={{ minHeight: 180 }} />
      </label>
    </>}

    {error && <p role="alert" className="notice error">{error}</p>}
    <div className="spread">
      {recordingActive
        ? <button type="button" className="btn" onClick={togglePause} disabled={phase === "sending" || !live}>
          {phase === "paused" && live ? "Resume" : "Pause"}</button>
        : onClose && <button type="button" className="btn" onClick={onClose}>Close</button>}
      <button type="button" className="btn primary" style={{ flex: 1 }} disabled={!canFile} onClick={() => void file()}>
        {phase === "sending" ? "Filing…" : "Done, file it"}</button>
    </div>
    {recordingActive && phase !== "sending" && <button type="button" className="btn ghost" onClick={switchToTyping}>
      Type instead (drops the recording)</button>}
  </>;
}

export function CaptureSheet({ mode, onClose, onFiled }: { mode: CaptureMode; onClose: () => void; onFiled: (filed: Filed) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    // A live recording is only dropped on purpose.
    if (panel.current?.querySelector(".rec-dot") && !window.confirm("Stop and drop this recording?")) return;
    onClose();
  }, [onClose]);
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = overflow; };
  }, [close]);
  return <div className="scrim" onClick={close}>
    <div ref={panel} className="sheet tall" role="dialog" aria-modal="true" aria-label="Talk or type" onClick={(event) => event.stopPropagation()}>
      <div className="grabber" aria-hidden="true" />
      <CapturePanel initialMode={mode} onFiled={onFiled} onClose={close} />
    </div>
  </div>;
}
