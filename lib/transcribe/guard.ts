import { reserveTranscribeSeconds, settleTranscribeCall } from "../db/transcribe";
import { estimateTranscribeCost, type TranscribeKind } from "./cost";

// Spend protection for transcription, the same shape as lib/model/guard.ts: limits come from env,
// a missing or invalid limit refuses the call (fails closed), a breach is logged and never retried.
//   TRANSCRIBE_MAX_SECONDS_PER_CAPTURE  longest single recording or live stream, in seconds
//   TRANSCRIBE_DAILY_SECONDS_CAP        all transcription in one UTC day, in seconds

export class TranscribeRefused extends Error {
  constructor(public readonly limit: string) {
    super(`Transcription refused: ${limit}.`);
    this.name = "TranscribeRefused";
  }
}

function refuse(limit: string): never {
  console.error(`Transcription refused: ${limit}. No retry.`);
  throw new TranscribeRefused(limit);
}

export function transcribeLimit(name: "TRANSCRIBE_MAX_SECONDS_PER_CAPTURE" | "TRANSCRIBE_DAILY_SECONDS_CAP"): number {
  const value = process.env[name]?.trim();
  if (!value || !/^\d+$/.test(value)) refuse(`${name} missing or invalid`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) refuse(`${name} invalid`);
  return parsed;
}

export type Reservation = { id: string; seconds: number };

// A recorded file: its length is known, so reserve exactly that.
export async function reserveFile(model: string, seconds: number): Promise<Reservation> {
  const perCapture = transcribeLimit("TRANSCRIBE_MAX_SECONDS_PER_CAPTURE");
  const daily = transcribeLimit("TRANSCRIBE_DAILY_SECONDS_CAP");
  if (!Number.isFinite(seconds) || seconds <= 0) refuse("recording length invalid");
  if (seconds > perCapture) refuse("TRANSCRIBE_MAX_SECONDS_PER_CAPTURE exceeded");
  return reserve("file", model, seconds, daily);
}

// A live stream: its length is not known, so reserve the most it may use; the relay cuts the
// stream at that many seconds and settle() lowers the row to what was really streamed.
export async function reserveLive(model: string): Promise<Reservation> {
  const perCapture = transcribeLimit("TRANSCRIBE_MAX_SECONDS_PER_CAPTURE");
  const daily = transcribeLimit("TRANSCRIBE_DAILY_SECONDS_CAP");
  return reserve("live", model, perCapture, daily);
}

async function reserve(kind: TranscribeKind, model: string, seconds: number, daily: number): Promise<Reservation> {
  const result = await reserveTranscribeSeconds({
    kind, model, seconds, estCostUsd: estimateTranscribeCost(kind, seconds), dailyCapSeconds: daily,
  });
  if (!result.ok) refuse("TRANSCRIBE_DAILY_SECONDS_CAP exceeded");
  return { id: result.id, seconds };
}

export async function settle(reservation: Reservation, kind: TranscribeKind, usedSeconds: number): Promise<void> {
  const seconds = Math.max(0, Math.min(usedSeconds, reservation.seconds));
  await settleTranscribeCall(reservation.id, seconds, estimateTranscribeCost(kind, seconds));
}
