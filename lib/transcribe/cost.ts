export type TranscribeKind = "file" | "live";

// Estimates in USD per audio minute, Deepgram Nova-3 pay-as-you-go with diarization, rounded up.
// Recorded here only to show spend; the guard counts seconds, not dollars. Check against the
// Deepgram console when prices change.
const perMinute: Record<TranscribeKind, number> = { file: 0.0065, live: 0.0095 };

export function estimateTranscribeCost(kind: TranscribeKind, seconds: number): number {
  return Math.round((seconds / 60) * perMinute[kind] * 1_000_000) / 1_000_000;
}
