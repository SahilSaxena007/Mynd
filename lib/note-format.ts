// B4: the editor's toolbar, as pure text edits on the Markdown and the selection. Each returns the new
// text and selection; applying the same button again to the result takes the format off.
export type Edit = { text: string; start: number; end: number };

export function wrapSelection(edit: Edit, open: string, close = open): Edit {
  const { text } = edit;
  // Marks hug the words, never the spaces around them, both when adding and when taking off.
  const raw = text.slice(edit.start, edit.end);
  const start = edit.start + (raw.length - raw.trimStart().length);
  const end = Math.max(start, edit.end - (raw.length - raw.trimEnd().length));
  const inner = text.slice(start, end);
  // Already wrapped (selection just inside the marks, or including them): unwrap.
  if (text.slice(start - open.length, start) === open && text.slice(end, end + close.length) === close) {
    return { text: text.slice(0, start - open.length) + inner + text.slice(end + close.length),
      start: start - open.length, end: end - open.length };
  }
  if (inner.startsWith(open) && inner.endsWith(close) && inner.length >= open.length + close.length) {
    const unwrapped = inner.slice(open.length, inner.length - close.length);
    return { text: text.slice(0, start) + unwrapped + text.slice(end), start, end: start + unwrapped.length };
  }
  return { text: text.slice(0, start) + open + inner + close + text.slice(end),
    start: start + open.length, end: end + open.length };
}

const TASK = /^\s*[-*+]\s+\[[ xX]\]/;

function lineRange(text: string, start: number, end: number) {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", end > start && text[end - 1] === "\n" ? end - 1 : end);
  return { from, to: newline < 0 ? text.length : newline };
}

// Prefix every selected line, or take the prefix off when every non-empty line already has it.
export function toggleLinePrefix({ text, start, end }: Edit, prefix: string, existing: RegExp): Edit {
  const { from, to } = lineRange(text, start, end);
  const lines = text.slice(from, to).split("\n");
  // To-do lines are already list items: the bullet button leaves them as they are.
  const touched = (line: string) => line.trim() && !TASK.test(line);
  const present = lines.filter(touched).every((line) => existing.test(line));
  const changed = lines.map((line) => !touched(line) ? line : present ? line.replace(existing, "")
    : prefix + line.replace(existing, ""));
  const block = changed.join("\n");
  return { text: text.slice(0, from) + block + text.slice(to), start: from, end: from + block.length };
}

export const toggleHeading = (edit: Edit) => toggleLinePrefix(edit, "## ", /^#{1,6}\s+/);
export const toggleBullets = (edit: Edit) => toggleLinePrefix(edit, "- ", /^\s*[-*+]\s+(?!\[[ xX]\])/);

// "In short" belongs on long notes only; on a short note it repeats what is already on screen.
export const LONG_NOTE_WORDS = 250;
export function isLongNote(body: string): boolean {
  return (body.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) >= LONG_NOTE_WORDS;
}
