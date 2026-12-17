import assert from "node:assert/strict";
import { formatCaptureBody, countSpeakers } from "../lib/transcribe/format";
import { readWav, repairWavHeader } from "../lib/transcribe/wav";
import { parseLiveMessage } from "../lib/transcribe/deepgram";
import { reserveFile, reserveLive, TranscribeRefused, transcribeLimit } from "../lib/transcribe/guard";
import { estimateTranscribeCost } from "../lib/transcribe/cost";

// Offline: no provider, no database. Run with `npm run transcribe:check`.

function wav(seconds: number, opts: { dataSize?: number; rate?: number; bits?: number; format?: number } = {}) {
  const rate = opts.rate ?? 16000; const bits = opts.bits ?? 16;
  const data = Math.round(seconds * rate * (bits / 8));
  const bytes = new Uint8Array(44 + data);
  const v = new DataView(bytes.buffer);
  const put = (at: number, s: string) => { for (let i = 0; i < 4; i++) bytes[at + i] = s.charCodeAt(i); };
  put(0, "RIFF"); v.setUint32(4, 36 + data, true); put(8, "WAVE");
  put(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, opts.format ?? 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * bits / 8, true); v.setUint16(32, bits / 8, true); v.setUint16(34, bits, true);
  put(36, "data"); v.setUint32(40, opts.dataSize ?? data, true);
  return bytes;
}

// WAV: length comes from the bytes, and a recording cut off before its header was finalised is
// read and repaired in full — nothing at the end is dropped.
assert.equal(readWav(wav(2.5))?.seconds, 2.5);
const unfinished = wav(3, { dataSize: 0 });
const info = readWav(unfinished)!;
assert.equal(info.seconds, 3);
const repaired = repairWavHeader(unfinished, info);
assert.equal(new DataView(repaired.buffer).getUint32(40, true), 96000);
assert.equal(readWav(repaired)?.seconds, 3);
assert.equal(readWav(wav(1, { format: 3 })), null, "float WAV refused");
assert.equal(readWav(new TextEncoder().encode("not a wav file at all, definitely not one!!")), null);

// Thought: one voice, speech joined, typed notes placed where they were typed.
assert.equal(formatCaptureBody("thought", [
  { start: 0, speaker: null, text: "Call the landlord about the boiler." },
  { start: 4, speaker: null, text: "And for Dan, the January guest list." },
  { start: 12, speaker: null, text: "Maybe a post about voice notes." },
], [{ at: 9, text: "three names, Ana, Leo and Sofia" }]),
"Call the landlord about the boiler. And for Dan, the January guest list.\n\nTyped: three names, Ana, Leo and Sofia\n\nMaybe a post about voice notes.");

// Meeting: numbered speakers (never named by code or model), turns merged, a header line.
const meeting = [
  { start: 0, speaker: 0, text: "Can we lock the guests?" },
  { start: 3, speaker: 0, text: "I have three names." },
  { start: 6, speaker: 1, text: "Yes, by Friday." },
];
assert.equal(formatCaptureBody("meeting", meeting, []),
  "Meeting recording\n\nSpeaker 1: Can we lock the guests? I have three names.\n\nSpeaker 2: Yes, by Friday.");
assert.equal(countSpeakers(meeting), 2);
// Typed notes alone still file; nothing at all files nothing.
assert.equal(formatCaptureBody("thought", [], [{ at: 0, text: "only typed" }]), "Typed: only typed");
assert.equal(formatCaptureBody("thought", [{ start: 0, speaker: null, text: "  " }], []), "");
// Every word in = every word out (no silent loss in formatting).
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const all = meeting.map((m) => m.text).join(" ");
assert.equal(words(formatCaptureBody("meeting", meeting, []).replace(/^Meeting recording|Speaker \d+:/gm, "")), words(all));

// Live messages: only provider Results become transcript; speakers only for meetings.
const result = JSON.stringify({ type: "Results", is_final: true,
  channel: { alternatives: [{ transcript: "hello there", words: [{ speaker: 1 }] }] } });
assert.deepEqual(parseLiveMessage(result, "meeting"), { final: true, text: "hello there", speaker: 1 });
assert.deepEqual(parseLiveMessage(result, "thought"), { final: true, text: "hello there", speaker: null });
assert.equal(parseLiveMessage(JSON.stringify({ type: "Metadata" }), "meeting"), null);
assert.equal(parseLiveMessage("{not json", "meeting"), null);

// Spend guard fails closed before any database or provider call.
async function refused(fn: () => Promise<unknown>, limit: RegExp) {
  await assert.rejects(fn, (e: unknown) => e instanceof TranscribeRefused && limit.test(e.limit));
}
async function guardCases() {
const quiet = console.error; console.error = () => {};
try {
  delete process.env.TRANSCRIBE_MAX_SECONDS_PER_CAPTURE; delete process.env.TRANSCRIBE_DAILY_SECONDS_CAP;
  await refused(() => reserveFile("nova-3", 10), /TRANSCRIBE_MAX_SECONDS_PER_CAPTURE missing/);
  await refused(() => reserveLive("nova-3"), /TRANSCRIBE_MAX_SECONDS_PER_CAPTURE missing/);
  process.env.TRANSCRIBE_MAX_SECONDS_PER_CAPTURE = "5400";
  await refused(() => reserveFile("nova-3", 10), /TRANSCRIBE_DAILY_SECONDS_CAP missing/);
  process.env.TRANSCRIBE_DAILY_SECONDS_CAP = "-1";
  await refused(() => reserveFile("nova-3", 10), /TRANSCRIBE_DAILY_SECONDS_CAP missing or invalid/);
  process.env.TRANSCRIBE_DAILY_SECONDS_CAP = "0";
  await refused(() => reserveFile("nova-3", 10), /TRANSCRIBE_DAILY_SECONDS_CAP invalid/);
  process.env.TRANSCRIBE_DAILY_SECONDS_CAP = "14400";
  await refused(() => reserveFile("nova-3", 5401), /PER_CAPTURE exceeded/);
  await refused(() => reserveFile("nova-3", Number.NaN), /length invalid/);
  assert.equal(transcribeLimit("TRANSCRIBE_DAILY_SECONDS_CAP"), 14400);
} finally {
  console.error = quiet;
}
}
assert.equal(estimateTranscribeCost("file", 1800), 0.195);

guardCases().then(() => console.log("PASS transcribe: WAV length and repair, thought/meeting/typed layout with no lost words, live message parsing, spend guard fails closed."), (error) => { console.error(error); process.exitCode = 1; });
