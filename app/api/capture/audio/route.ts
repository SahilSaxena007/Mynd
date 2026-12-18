import { withAuth } from "@/lib/auth";
import { insertCapture } from "@/lib/db/queries";
import { RecordingInvalid, TranscribeRefused, transcribeRecording, type TypedNote } from "@/lib/transcribe";

// B2: the phone's "Done, file it". Multipart form: `audio` (16 kHz mono 16-bit WAV), `mode`
// (thought | meeting), `typed` (JSON [{at, text}] — what was typed while it listened, `at` in
// seconds of recording). The whole recording is transcribed here, then filed as one capture.
// The phone keeps its copy of the recording until this returns 201.

const MAX_BYTES = 200 * 1024 * 1024;

function parseTyped(raw: FormDataEntryValue | null): TypedNote[] | null {
  if (raw === null) return [];
  if (typeof raw !== "string" || raw.length > 100_000) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    const notes: TypedNote[] = [];
    for (const item of value) {
      if (!item || typeof item !== "object") return null;
      const { at, text } = item as { at?: unknown; text?: unknown };
      if (typeof at !== "number" || !Number.isFinite(at) || at < 0 || typeof text !== "string") return null;
      notes.push({ at, text });
    }
    return notes;
  } catch {
    return null;
  }
}

export const POST = withAuth(async (req) => {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return Response.json({ error: "Recording too large." }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Expected a multipart form." }, { status: 400 });
  }
  const audio = form.get("audio");
  const mode = form.get("mode") === "meeting" ? "meeting" : "thought";
  const typed = parseTyped(form.get("typed"));
  if (!(audio instanceof Blob)) return Response.json({ error: "Missing audio." }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "Recording too large." }, { status: 413 });
  if (!typed) return Response.json({ error: "Typed notes must be a JSON list of {at, text}." }, { status: 400 });

  let transcript;
  try {
    transcript = await transcribeRecording({ wav: new Uint8Array(await audio.arrayBuffer()), mode, typed });
  } catch (error) {
    if (error instanceof RecordingInvalid) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof TranscribeRefused) {
      return Response.json({ error: "Transcription limit reached. The recording is kept on your phone." }, { status: 429 });
    }
    throw error;
  }
  if (!transcript.body.trim()) {
    return Response.json({ error: "Nothing was heard or typed." }, { status: 422 });
  }
  if (transcript.body.length > 1_000_000) {
    return Response.json({ error: "Transcript too long to file." }, { status: 413 });
  }
  const capture = await insertCapture({ body: transcript.body, device: "phone", kind: mode === "meeting" ? "meeting" : "text", capturedAt: new Date() });
  return Response.json({
    id: capture.id, capturedAt: capture.capturedAt, seconds: Math.round(transcript.seconds),
    words: transcript.words, speakers: transcript.speakers,
  }, { status: 201 });
});
