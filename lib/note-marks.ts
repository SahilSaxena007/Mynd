import type { Root, Nodes, PhrasingContent } from "mdast";

// B4: the two marks Markdown lacks, kept in the note's Markdown so the organiser and Ask still read
// plain text: ++underline++ and ==highlight== (=={green}highlight== for another colour). They only
// count with words hard against them, so "C++ and C++" and "a == b" stay as they are.
export const HIGHLIGHTS = {
  yellow: "#fff3a3", green: "#c9f2cf", blue: "#cfe4ff", pink: "#ffd6e8",
} as const;
export type Highlight = keyof typeof HIGHLIGHTS;
const DELIMITER = /==(?:\{(yellow|green|blue|pink)\}|(?!\{\w*\}))|\+\+/g;

type Token =
  | { kind: "node"; node: PhrasingContent }
  | { kind: "delim"; mark: "u" | "mark"; color: Highlight | null; raw: string; open: boolean; close: boolean };

const space = (char: string | undefined) => char !== undefined && /\s/u.test(char);
const word = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);

function tokenize(children: PhrasingContent[]): Token[] {
  const tokens: Token[] = [];
  for (const child of children) {
    if (child.type !== "text") { tokens.push({ kind: "node", node: child }); continue; }
    const value = child.value;
    let last = 0;
    for (const match of value.matchAll(DELIMITER)) {
      const at = match.index;
      const before = at > 0 ? value[at - 1] : undefined;
      const after = value[at + match[0].length];
      const colored = !!match[1];
      // Words hard against the inside; a node edge counts as a boundary.
      const open = after !== undefined ? !space(after) && !word(before) : !word(before);
      const close = !colored && (before !== undefined ? !space(before) && !word(after) : !word(after));
      if (!open && !close) continue;
      if (at > last) tokens.push({ kind: "node", node: { type: "text", value: value.slice(last, at) } });
      tokens.push({ kind: "delim", mark: match[0] === "++" ? "u" : "mark",
        color: (match[1] as Highlight | undefined) ?? (match[0] === "++" ? null : "yellow"), raw: match[0], open, close });
      last = at + match[0].length;
    }
    if (last === 0) tokens.push({ kind: "node", node: child });
    else if (last < value.length) tokens.push({ kind: "node", node: { type: "text", value: value.slice(last) } });
  }
  return tokens;
}

function build(tokens: Token[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.kind === "node") { out.push(token.node); continue; }
    const end = token.open ? tokens.findIndex((other, j) => j > i + 1 && other.kind === "delim"
      && other.mark === token.mark && other.close) : -1;
    if (end < 0) { out.push({ type: "text", value: token.raw }); continue; }
    const children = build(tokens.slice(i + 1, end));
    out.push({
      type: "noteMark", children,
      data: token.mark === "u"
        ? { hName: "u" }
        : { hName: "mark", hProperties: { "data-color": token.color, style: `background:${HIGHLIGHTS[token.color!]};color:inherit;padding:0 .1em;border-radius:2px` } },
    } as unknown as PhrasingContent);
    i = end;
  }
  // Merge adjacent text so later passes see whole runs.
  return out.reduce<PhrasingContent[]>((merged, node) => {
    const previous = merged[merged.length - 1];
    if (node.type === "text" && previous?.type === "text") previous.value += node.value;
    else merged.push(node);
    return merged;
  }, []);
}

function walk(node: Nodes) {
  if (!("children" in node)) return;
  const phrasing = node.type === "paragraph" || node.type === "heading" || node.type === "emphasis"
    || node.type === "strong" || node.type === "delete" || node.type === "link" || node.type === "tableCell";
  if (phrasing) node.children = build(tokenize(node.children as PhrasingContent[])) as typeof node.children;
  for (const child of node.children) walk(child as Nodes);
}

export function remarkNoteMarks() {
  return (tree: Root) => walk(tree);
}
