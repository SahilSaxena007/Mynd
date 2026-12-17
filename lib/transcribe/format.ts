// Turns a provider transcript plus what the user typed while it listened into the capture text.
// Pure and deterministic: code decides layout, never a model. Speakers stay numbered ("Speaker 1");
// names come later from the user or the calendar (B5), never guessed.

export type CaptureMode = "thought" | "meeting";
export type Utterance = { start: number; speaker: number | null; text: string };
export type TypedNote = { at: number; text: string };

type Block = { kind: "speech"; start: number; speaker: number | null; text: string }
  | { kind: "typed"; start: number; text: string };

export function formatCaptureBody(mode: CaptureMode, utterances: Utterance[], typed: TypedNote[]): string {
  const blocks: Block[] = [
    ...utterances.filter((u) => u.text.trim()).map((u) => ({ kind: "speech" as const, start: u.start, speaker: u.speaker, text: u.text.trim() })),
    ...typed.filter((t) => t.text.trim()).map((t) => ({ kind: "typed" as const, start: t.at, text: t.text.trim() })),
  ];
  // Stable order by time; a note typed at the same second as speech goes after it.
  blocks.sort((a, b) => a.start - b.start || (a.kind === b.kind ? 0 : a.kind === "speech" ? -1 : 1));

  const parts: string[] = [];
  let open: { speaker: number | null; words: string[] } | null = null;
  const flush = () => {
    if (!open) return;
    const text = open.words.join(" ");
    parts.push(mode === "meeting" && open.speaker !== null ? `Speaker ${open.speaker + 1}: ${text}` : text);
    open = null;
  };
  for (const block of blocks) {
    if (block.kind === "typed") {
      flush();
      parts.push(`Typed: ${block.text}`);
      continue;
    }
    const speaker = mode === "meeting" ? block.speaker : null;
    if (open && open.speaker === speaker) open.words.push(block.text);
    else { flush(); open = { speaker, words: [block.text] }; }
  }
  flush();
  if (!parts.length) return "";
  return (mode === "meeting" ? ["Meeting recording", ...parts] : parts).join("\n\n");
}

export function countSpeakers(utterances: Utterance[]): number {
  return new Set(utterances.filter((u) => u.speaker !== null && u.text.trim()).map((u) => u.speaker)).size;
}
