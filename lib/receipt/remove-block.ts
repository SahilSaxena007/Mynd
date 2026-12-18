// A move takes exactly the block the organiser wrote out of the note it was put in, and nothing else.
// Pure and byte-checked: every other byte of the note survives, in order. If the block is not there
// exactly once (the person edited it, or the same words appear twice), nothing is removed.
export type BlockRemoval = { newBody: string; at: number; removed: string };

export function removeBlockOnce(body: string, block: string): BlockRemoval | null {
  if (!block) return null;
  const at = body.indexOf(block);
  if (at < 0 || body.indexOf(block, at + 1) >= 0) return null;
  // A whole block only: it must start and end on line boundaries.
  const end = at + block.length;
  if ((at > 0 && body[at - 1] !== "\n") || (end < body.length && body[end] !== "\n" && body[end] !== "\r")) return null;
  // Take the separator before it with it, so no extra blank line is left behind: a blank line when the
  // block stood alone between blank lines (or at the end), else one line break. At the very start, the
  // line break after it instead.
  const before = body.slice(0, at);
  const after = body.slice(end);
  const nl = before.endsWith("\r\n") || after.startsWith("\r\n") ? "\r\n" : "\n";
  let start = at;
  let stop = end;
  if (before.endsWith(nl + nl) && (!after || after.startsWith(nl + nl))) start -= 2 * nl.length;
  else if (before.endsWith(nl)) start -= nl.length;
  else if (after.startsWith(nl)) stop += nl.length;
  const result = { newBody: body.slice(0, start) + body.slice(stop), at: start, removed: body.slice(start, stop) };
  if (result.newBody.slice(0, start) + result.removed + result.newBody.slice(start) !== body
    || !result.removed.includes(block)) throw new Error("Block removal failed byte-preservation assertion.");
  return result;
}

// A new note made by a move is titled from the item's first words; the person can rename it.
export function titleFromItem(text: string): string {
  const words = text.replace(/^\s*(?:[-*+] (?:\[[ xX]\] )?|\d+\. )/, "").replace(/[#*_`>]/g, "").trim().split(/\s+/);
  const title = words.slice(0, 6).join(" ");
  return (words.length > 6 ? `${title}…` : title) || "Moved item";
}
