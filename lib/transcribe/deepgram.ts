import WebSocket from "ws";
import type { CaptureMode, Utterance } from "./format";

// The only file that talks to the transcription provider. The key is read here, on the server,
// and never leaves it: the phone streams to our relay and uploads to our API.

const base = "api.deepgram.com/v1/listen";

function key(): string {
  const value = process.env.DEEPGRAM_API_KEY?.trim();
  if (!value) throw new Error("DEEPGRAM_API_KEY is not set.");
  return value;
}

export function transcribeModel(): string {
  return process.env.TRANSCRIBE_MODEL?.trim() || "nova-3";
}

function params(mode: CaptureMode, extra: Record<string, string>): string {
  const p = new URLSearchParams({
    model: transcribeModel(), language: process.env.TRANSCRIBE_LANGUAGE?.trim() || "en",
    smart_format: "true", punctuate: "true", ...extra,
  });
  // Speaker separation only for meetings; a thought is one voice.
  if (mode === "meeting") p.set("diarize", "true");
  return p.toString();
}

// The provider refused the request outright (4xx/5xx): nothing was transcribed, nothing billed.
export class ProviderRejected extends Error {}

export type FileTranscript = { utterances: Utterance[]; durationSeconds: number };

type PrerecordedResponse = {
  metadata?: { duration?: number };
  results?: { utterances?: { start: number; transcript: string; speaker?: number }[] };
};

export async function transcribeWav(wav: Uint8Array, mode: CaptureMode): Promise<FileTranscript> {
  const response = await fetch(`https://${base}?${params(mode, { utterances: "true" })}`, {
    method: "POST",
    headers: { Authorization: `Token ${key()}`, "Content-Type": "audio/wav" },
    body: new Blob([new Uint8Array(wav)], { type: "audio/wav" }),
    signal: AbortSignal.timeout(10 * 60_000),
  });
  if (!response.ok) {
    // Status only: the provider's error body can echo request details.
    throw new ProviderRejected(`Transcription provider returned ${response.status}.`);
  }
  const data = await response.json() as PrerecordedResponse;
  const utterances = (data.results?.utterances ?? []).map((u) => ({
    start: u.start, text: u.transcript, speaker: mode === "meeting" && typeof u.speaker === "number" ? u.speaker : null,
  }));
  return { utterances, durationSeconds: data.metadata?.duration ?? 0 };
}

export const LIVE_SAMPLE_RATE = 16_000;

// Opens the provider's streaming socket for 16 kHz mono 16-bit PCM.
export function openLiveSocket(mode: CaptureMode): WebSocket {
  const query = params(mode, {
    encoding: "linear16", sample_rate: String(LIVE_SAMPLE_RATE), channels: "1",
    interim_results: "true", endpointing: "300",
  });
  return new WebSocket(`wss://${base}?${query}`, { headers: { Authorization: `Token ${key()}` } });
}

export type LiveResult = { final: boolean; text: string; speaker: number | null };

export function parseLiveMessage(raw: string, mode: CaptureMode): LiveResult | null {
  let message: unknown;
  try { message = JSON.parse(raw); } catch { return null; }
  if (!message || typeof message !== "object") return null;
  const m = message as { type?: string; is_final?: boolean;
    channel?: { alternatives?: { transcript?: string; words?: { speaker?: number }[] }[] } };
  if (m.type !== "Results") return null;
  const alt = m.channel?.alternatives?.[0];
  const text = alt?.transcript ?? "";
  if (!text) return null;
  const speaker = mode === "meeting" ? alt?.words?.find((w) => typeof w.speaker === "number")?.speaker ?? null : null;
  return { final: Boolean(m.is_final), text, speaker };
}

export const KEEP_ALIVE = JSON.stringify({ type: "KeepAlive" });
export const CLOSE_STREAM = JSON.stringify({ type: "CloseStream" });
