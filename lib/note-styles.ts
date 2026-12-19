// B4: five writing styles, one per note, stored as its id. The same id renders the same everywhere.
export const NOTE_STYLES = {
  clean: { label: "Clean", font: "var(--font-inter), Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", headingWeight: 600, size: 16 },
  classic: { label: "Classic", font: "Charter, 'Iowan Old Style', Georgia, 'Times New Roman', serif", headingWeight: 600, size: 18 },
  display: { label: "Bold display", font: "var(--font-grotesk), 'Space Grotesk', system-ui, sans-serif", headingWeight: 700, size: 17 },
  typewriter: { label: "Typewriter", font: "var(--font-typewriter), 'Courier New', ui-monospace, monospace", headingWeight: 700, size: 16 },
  handwritten: { label: "Handwritten", font: "var(--font-handwritten), 'Segoe Print', 'Bradley Hand', cursive", headingWeight: 700, size: 22 },
} as const;
export type NoteStyle = keyof typeof NOTE_STYLES;
export const isNoteStyle = (value: unknown): value is NoteStyle =>
  typeof value === "string" && Object.hasOwn(NOTE_STYLES, value);
