"use client";

// B10: hold-to-talk in the browser. Records the microphone as 16 kHz mono 16-bit PCM and hands back a
// WAV, the same shape the phone app sends to /api/capture/audio. Kept in memory until the server
// confirms the capture, so a failed upload can be retried without losing a word.
const TARGET_RATE = 16_000;

export type Recorder = {
  pause(): void;
  resume(): void;
  seconds(): number;
  level(): number;
  stop(): Blob;
  cancel(): void;
};

export function canRecord(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia
    && typeof (window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext) === "function";
}

export async function startRecorder(): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new Context();
  const source = context.createMediaStreamSource(stream);
  // ScriptProcessor is deprecated but works everywhere, including Android WebViews and Safari.
  const processor = context.createScriptProcessor(4096, 1, 1);
  const ratio = context.sampleRate / TARGET_RATE;
  const chunks: Int16Array[] = [];
  let samples = 0;
  let paused = false;
  let carry = 0;
  let lastLevel = 0;

  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < input.length; i += 16) sum += input[i] * input[i];
    lastLevel = Math.min(1, Math.sqrt(sum / (input.length / 16)) * 4);
    if (paused) return;
    // Average each block of source samples into one 16 kHz sample.
    const out = new Int16Array(Math.floor((input.length - carry) / ratio) + 1);
    let n = 0;
    for (let position = carry; position < input.length; position += ratio) {
      const start = Math.floor(position);
      const end = Math.min(input.length, Math.floor(position + ratio));
      let total = 0;
      for (let i = start; i < end; i++) total += input[i];
      const value = end > start ? total / (end - start) : input[start] ?? 0;
      out[n++] = Math.max(-32768, Math.min(32767, Math.round(value * 32767)));
      carry = position + ratio - input.length;
    }
    chunks.push(out.subarray(0, n));
    samples += n;
  };
  source.connect(processor);
  processor.connect(context.destination);

  function close() {
    processor.disconnect();
    source.disconnect();
    stream.getTracks().forEach((track) => track.stop());
    void context.close().catch(() => {});
  }

  return {
    pause() { paused = true; },
    resume() { paused = false; },
    seconds: () => samples / TARGET_RATE,
    level: () => (paused ? 0 : lastLevel),
    stop() { close(); return wav(chunks, samples); },
    cancel() { close(); chunks.length = 0; },
  };
}

function wav(chunks: Int16Array[], samples: number): Blob {
  const header = new DataView(new ArrayBuffer(44));
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) header.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, "RIFF");
  header.setUint32(4, 36 + samples * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, TARGET_RATE, true);
  header.setUint32(28, TARGET_RATE * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  text(36, "data");
  header.setUint32(40, samples * 2, true);
  return new Blob([header.buffer, ...chunks.map((chunk) => chunk.slice().buffer)], { type: "audio/wav" });
}
