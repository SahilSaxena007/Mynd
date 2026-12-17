// B0: answers carry their references inline, e.g. "Buy compost [U1]." Code decides which markers
// survive: only references issued for this ask, so a chip can never point at something unread.
const MARKER = /([ \t]*)\[\s*([NU]\d+(?:\s*[,;]\s*[NU]\d+)*)\s*\]/g;

export function inlineRefs(answer: string): string[] {
  return [...new Set([...answer.matchAll(MARKER)].flatMap((match) => match[2].split(/[,;]/).map((ref) => ref.trim())))];
}

// Rewrite markers so each valid reference is its own marker and invalid ones disappear.
// `render` turns one valid reference into the text that replaces it.
export function rewriteMarkers(answer: string, valid: ReadonlySet<string>,
  render: (ref: string) => string = (ref) => `[${ref}]`): string {
  return answer.replace(MARKER, (_match, space: string, refs: string) => {
    const kept = refs.split(/[,;]/).map((ref) => ref.trim()).filter((ref) => valid.has(ref)).map(render).join("");
    return kept ? space + kept : ""; // a dropped marker takes its leading space with it
  });
}

// Markdown links whose href is "#cite-<ref>": the Ask screen turns each into a source chip.
export function linkCitations(answer: string, valid: ReadonlySet<string>): string {
  return rewriteMarkers(answer, valid, (ref) => `[${ref}](#cite-${ref})`);
}

// One-line preview for a collapsed answer: no markers, no Markdown punctuation.
export function plainAnswer(answer: string): string {
  return rewriteMarkers(answer, new Set()).replace(/^#+\s*/gm, "").replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/[*_`]+/g, "").trim();
}
