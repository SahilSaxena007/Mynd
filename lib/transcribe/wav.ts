// Reads the length of a PCM WAV file from its header, without trusting a client-supplied number.
// The phone writes 16 kHz mono 16-bit WAV; anything else is rejected before it can cost money.
export type WavInfo = { sampleRate: number; channels: number; bitsPerSample: number; dataBytes: number; dataOffset: number; seconds: number };

export function readWav(bytes: Uint8Array): WavInfo | null {
  if (bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let offset = 12;
  let format: Omit<WavInfo, "dataBytes" | "dataOffset" | "seconds"> | null = null;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      if (view.getUint16(body, true) !== 1) return null; // PCM only
      format = {
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (!format || !format.sampleRate || !format.channels || !format.bitsPerSample) return null;
      // A header the recorder never finalised (phone died mid-recording) says 0 or too much:
      // the bytes actually present are the truth.
      const present = bytes.length - body;
      const dataBytes = size === 0 || size > present ? present : size;
      const bytesPerSecond = format.sampleRate * format.channels * (format.bitsPerSample / 8);
      return { ...format, dataBytes, dataOffset: body, seconds: dataBytes / bytesPerSecond };
    }
    offset = body + size + (size % 2);
  }
  return null;
}

// Makes the header's sizes match the bytes present (a recording cut off before it was finalised),
// so the provider reads the whole file. Returns the same array, patched in place.
export function repairWavHeader(bytes: Uint8Array, info: WavInfo): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  view.setUint32(info.dataOffset - 4, info.dataBytes, true);
  view.setUint32(4, info.dataOffset + info.dataBytes - 8, true);
  return bytes.subarray(0, info.dataOffset + info.dataBytes);
}
