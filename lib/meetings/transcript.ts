// B5: a meeting's transcript is its capture body, laid out by B2 (lib/transcribe/format.ts):
// "Meeting recording", then "Speaker N: …" turns and "Typed: …" lines, blank-line separated.
// Pure code. Names are only ever the person's own (`speakers`), shown over the numbers.
export type Speakers = Record<string, string>; // "1" → "Dan"
export type Turn = { speaker: number | null; label: string; text: string; typed: boolean };

export const MEETING_HEADER = "Meeting recording";
const TURN = /^Speaker (\d{1,2}): ([\s\S]*)$/;

export function isMeetingBody(body: string): boolean {
  return body === MEETING_HEADER || body.startsWith(`${MEETING_HEADER}\n`);
}

function blocks(body: string): string[] {
  return body.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean)
    .filter((block, index) => !(index === 0 && block === MEETING_HEADER));
}

export function speakerNumbers(body: string): number[] {
  const found = new Set<number>();
  for (const block of blocks(body)) {
    const match = TURN.exec(block);
    if (match) found.add(Number(match[1]));
  }
  return [...found].sort((a, b) => a - b);
}

export function speakerName(speakers: Speakers, speaker: number): string {
  return speakers[String(speaker)]?.trim() || `Speaker ${speaker}`;
}

export function turns(body: string, speakers: Speakers): Turn[] {
  return blocks(body).map((block) => {
    const turn = TURN.exec(block);
    if (turn) return { speaker: Number(turn[1]), label: speakerName(speakers, Number(turn[1])), text: turn[2].trim(), typed: false };
    if (block.startsWith("Typed: ")) return { speaker: null, label: "Typed", text: block.slice(7).trim(), typed: true };
    return { speaker: null, label: "", text: block, typed: false };
  });
}

// What the summariser reads: the person's names in place of the numbers, nothing else changed.
export function namedTranscript(body: string, speakers: Speakers): string {
  return turns(body, speakers).map((turn) => turn.label ? `${turn.label}: ${turn.text}` : turn.text).join("\n\n");
}

// Names the person may enter: short, one line, no markup that could pose as a speaker turn.
export function cleanSpeakers(input: unknown, present: number[]): Speakers | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out: Speakers = {};
  for (const [key, value] of Object.entries(input)) {
    if (!/^\d{1,2}$/.test(key) || !present.includes(Number(key)) || typeof value !== "string") return null;
    const name = value.trim();
    if (name.length > 60 || /[\r\n:]/.test(name)) return null;
    if (name) out[key] = name;
  }
  return out;
}

const normal = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}']+/gu, " ").trim();

// A decision or to-do is kept only if what it quotes was really said: its words, in order, appear in
// one turn of the transcript (case and punctuation aside). The check is code; the model only proposes.
export function quoteWasSaid(quote: string, body: string): boolean {
  const wanted = normal(quote);
  if (wanted.split(" ").length < 2) return false;
  return turns(body, {}).some((turn) => ` ${normal(turn.text)} `.includes(` ${wanted} `));
}
