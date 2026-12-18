import { useCallback, useEffect, useRef, useState } from "react";
import { PermissionsAndroid, Platform } from "react-native";
import { Recorder } from "../modules/mynd-recorder";
import { fileRecording, FileError, type Filed, type Mode, type TypedNote } from "./api";
import { LiveTranscript, type LiveState } from "./live";

// One capture, from "hold the mic" to "filed". The recording itself runs in the Android foreground
// service, so it keeps going with the screen off; this hook only mirrors its state for the sheet.

export type Line =
  | { kind: "speech"; text: string; speaker: number | null }
  | { kind: "typed"; text: string };

export type Phase = "idle" | "starting" | "recording" | "paused" | "filing" | "filed" | "failed";

export type PendingMeta = { mode: Mode; typed: TypedNote[]; startedAt: string };

async function askPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const mic = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  if (mic !== PermissionsAndroid.RESULTS.GRANTED) return false;
  if (Number(Platform.Version) >= 33) {
    // The "Mynd is listening" notification. Recording works without it, but then nothing on screen
    // says the mic is on, so ask.
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  return true;
}

export function useCapture(onFiled: () => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setModeState] = useState<Mode>("thought");
  const [seconds, setSeconds] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [interim, setInterim] = useState<{ text: string; speaker: number | null } | null>(null);
  const [live, setLive] = useState<LiveState>("off");
  const [result, setResult] = useState<Filed | null>(null);
  const [error, setError] = useState<string | null>(null);

  const typed = useRef<TypedNote[]>([]);
  const secondsRef = useRef(0);
  const modeRef = useRef<Mode>("thought");
  const path = useRef<string | null>(null);
  const uri = useRef<string | null>(null);
  const startedAt = useRef<string>("");
  const transcript = useRef<LiveTranscript | null>(null);

  useEffect(() => {
    if (!Recorder) return;
    const audio = Recorder.addListener("onAudio", (event) => {
      secondsRef.current = event.seconds;
      setSeconds(event.seconds);
      transcript.current?.sendBase64(event.data);
    });
    const status = Recorder.addListener("onStatus", (event) => {
      if (typeof event.seconds === "number") { secondsRef.current = event.seconds; setSeconds(event.seconds); }
      if (event.event === "mic_unavailable") setError("The microphone is busy or blocked. Recording is paused.");
      if (event.event === "mic_lost") setError("The microphone stopped responding.");
    });
    return () => { audio.remove(); status.remove(); };
  }, []);

  const saveMeta = useCallback(() => {
    if (!Recorder || !path.current) return;
    const meta: PendingMeta = { mode: modeRef.current, typed: typed.current, startedAt: startedAt.current };
    Recorder.writeMeta(path.current, JSON.stringify(meta));
  }, []);

  const startLive = useCallback((m: Mode) => {
    transcript.current?.finish();
    const t = new LiveTranscript(m, {
      onLine: (line) => {
        if (line.final) {
          setInterim(null);
          setLines((prev) => {
            const last = prev[prev.length - 1];
            // Join a speaker's consecutive finals into one paragraph.
            if (last && last.kind === "speech" && last.speaker === line.speaker) {
              return [...prev.slice(0, -1), { ...last, text: `${last.text} ${line.text}` }];
            }
            return [...prev, { kind: "speech", text: line.text, speaker: line.speaker }];
          });
        } else {
          setInterim({ text: line.text, speaker: line.speaker });
        }
      },
      onState: setLive,
    });
    transcript.current = t;
    t.start();
  }, []);

  const start = useCallback(async (initial: Mode) => {
    if (!Recorder) { setError("Recording needs the Android app."); setPhase("failed"); return; }
    setPhase("starting");
    setError(null); setResult(null); setLines([]); setInterim(null); setSeconds(0);
    typed.current = []; secondsRef.current = 0;
    if (!(await askPermissions())) {
      setError("Mynd needs the microphone to listen. Allow it in Settings → Apps → Mynd → Permissions.");
      setPhase("failed");
      return;
    }
    modeRef.current = initial; setModeState(initial);
    let status = await Recorder.start(initial);
    // The service starts a moment later; wait for it, so Pause and Done always reach a running recorder.
    for (let i = 0; i < 30 && !Recorder.status().path; i++) await new Promise((r) => setTimeout(r, 100));
    const running = Recorder.status();
    if (running.path) status = running;
    path.current = status.path ?? null;
    uri.current = status.uri ?? null;
    startedAt.current = new Date().toISOString();
    saveMeta();
    setPhase("recording");
    startLive(initial);
  }, [saveMeta, startLive]);

  // Re-attach to a recording still running in the service (the app was closed and reopened).
  const resumeIfRecording = useCallback((): boolean => {
    if (!Recorder) return false;
    const status = Recorder.status();
    if (!status.recording) return false;
    path.current = status.path ?? null;
    uri.current = status.uri ?? null;
    const m: Mode = status.mode === "meeting" ? "meeting" : "thought";
    modeRef.current = m; setModeState(m);
    secondsRef.current = status.seconds ?? 0; setSeconds(status.seconds ?? 0);
    setPhase(status.paused ? "paused" : "recording");
    startLive(m);
    return true;
  }, [startLive]);

  const setMode = useCallback((m: Mode) => {
    modeRef.current = m; setModeState(m);
    Recorder?.setMode(m);
    transcript.current?.setMode(m);
    saveMeta();
  }, [saveMeta]);

  const pause = useCallback(() => {
    if (Recorder?.pause()) setPhase("paused");
  }, []);
  const resume = useCallback(() => {
    if (Recorder?.resume()) { setPhase("recording"); setError(null); }
  }, []);

  const addTyped = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean) return;
    typed.current = [...typed.current, { at: secondsRef.current, text: clean }];
    setLines((prev) => [...prev, { kind: "typed", text: clean }]);
    saveMeta();
  }, [saveMeta]);

  const upload = useCallback(async (fileUri: string, filePath: string, m: Mode, notes: TypedNote[]) => {
    setPhase("filing"); setError(null);
    try {
      const filed = await fileRecording(fileUri, m, notes);
      Recorder?.markFiled(filePath);
      setResult(filed);
      setPhase("filed");
      onFiled();
    } catch (e) {
      setError(e instanceof FileError ? e.message : `Mynd could not file it (${e instanceof Error ? e.message : String(e)}). Your recording is saved on this phone.`);
      setPhase("failed");
      onFiled(); // refresh the "waiting to file" list either way
    }
  }, [onFiled]);

  const done = useCallback(async (leftover: string) => {
    if (!Recorder) return;
    addTyped(leftover);
    saveMeta();
    setPhase("filing");
    const status = await Recorder.stop();
    transcript.current?.finish();
    transcript.current = null;
    const fileUri = status.uri ?? uri.current;
    const filePath = status.path ?? path.current;
    if (!fileUri || !filePath) { setError("The recording could not be found."); setPhase("failed"); return; }
    uri.current = fileUri; path.current = filePath;
    await upload(fileUri, filePath, modeRef.current, typed.current);
  }, [addTyped, saveMeta, upload]);

  const retry = useCallback(async () => {
    if (uri.current && path.current) await upload(uri.current, path.current, modeRef.current, typed.current);
  }, [upload]);

  const reset = useCallback(() => {
    setPhase("idle"); setLines([]); setInterim(null); setResult(null); setError(null); setSeconds(0);
    path.current = null; uri.current = null; typed.current = [];
  }, []);

  return { phase, mode, seconds, lines, interim, live, result, error,
    start, resumeIfRecording, setMode, pause, resume, addTyped, done, retry, reset };
}
