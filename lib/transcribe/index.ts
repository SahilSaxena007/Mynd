import { reserveFile, settle } from "./guard";
import { ProviderRejected, transcribeModel, transcribeWav } from "./deepgram";
import { countSpeakers, formatCaptureBody, type CaptureMode, type TypedNote } from "./format";
import { readWav, repairWavHeader } from "./wav";

export { TranscribeRefused } from "./guard";
export type { CaptureMode, TypedNote } from "./format";

export class RecordingInvalid extends Error {}

export type RecordingTranscript = { body: string; seconds: number; speakers: number; words: number };

// The authoritative transcript: the whole recording, sent once the phone says "Done". The live
// transcript the sheet shows is only a preview; this is what gets filed, so a dropped connection
// in a pocket never loses words.
export async function transcribeRecording(input: {
  wav: Uint8Array; mode: CaptureMode; typed: TypedNote[];
}): Promise<RecordingTranscript> {
  const info = readWav(input.wav);
  if (!info || info.bitsPerSample !== 16) throw new RecordingInvalid("Recording must be 16-bit PCM WAV.");
  if (info.dataBytes === 0) {
    return { body: formatCaptureBody(input.mode, [], input.typed), seconds: 0, speakers: 0, words: 0 };
  }
  const reservation = await reserveFile(transcribeModel(), Math.ceil(info.seconds));
  let result;
  try {
    result = await transcribeWav(repairWavHeader(input.wav, info), input.mode);
  } catch (error) {
    // A refused request cost nothing, so it gives its seconds back; a timeout or a dropped
    // connection may still have been billed, so its reservation stands.
    if (error instanceof ProviderRejected) await settle(reservation, "file", 0);
    throw error;
  }
  await settle(reservation, "file", Math.ceil(result.durationSeconds || info.seconds));
  const body = formatCaptureBody(input.mode, result.utterances, input.typed);
  const words = result.utterances.reduce((n, u) => n + u.text.split(/\s+/).filter(Boolean).length, 0);
  return { body, seconds: info.seconds, speakers: countSpeakers(result.utterances), words };
}
