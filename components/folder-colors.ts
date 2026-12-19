// B10: Spaces wear the Look A colours. A colour picked in Mynd (one of these) is kept; the older
// seeded colours map by space, and anything else takes the next colour in turn.
import { SPACE_COLORS } from "@/lib/spaces";
export { SPACE_COLORS };

const bySlug: Record<string, string> = {
  ideas: "#5B3FC4", mynd: "#5B3FC4", tasks: "#E0A100", personal: "#1F7A4D", work: "#2F6FD6",
  learning: "#B4541A", journal: "#C2417A", inbox: "#6B6974",
};

function hash(text: string) {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

export function folderColor(folder: { slug: string; color: string | null }): string {
  const own = folder.color?.toUpperCase();
  if (own && (SPACE_COLORS as readonly string[]).includes(own)) return own;
  return bySlug[folder.slug] ?? SPACE_COLORS[hash(folder.slug) % (SPACE_COLORS.length - 1)];
}

// A space's description is also the organiser's filing rule ("GROUPING: …"); people see the first part.
export function spaceBlurb(description: string | null | undefined): string {
  const text = (description ?? "").split(/\bGROUPING:/)[0].trim().replace(/\s*\.$/, "");
  if (/^Catch-all for items the organizer/i.test(text)) return "Things Mynd wasn't sure where to put";
  if (/^Daily journal/i.test(text)) return "A page for each day";
  return text;
}

// Biggest spaces first; the catch-alls (Inbox, Journal) last.
export function orderSpaces<F extends { id: string; slug: string; name: string }>(folders: F[], counts: Map<string, number>): F[] {
  const last = (folder: F) => (folder.slug === "inbox" ? 2 : folder.slug === "journal" ? 1 : 0);
  return [...folders].sort((a, b) => last(a) - last(b) || (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name));
}

export function noteCounts(notes: { folderId: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const note of notes) counts.set(note.folderId, (counts.get(note.folderId) ?? 0) + 1);
  return counts;
}
