// B10: Spaces (folders, renamed) wear the Look A colours.
export const SPACE_COLORS = ["#5B3FC4", "#E0A100", "#1F7A4D", "#2F6FD6", "#B4541A", "#C2417A", "#2B8C8C", "#6B6974"] as const;

// What a person may change about a space: its name and its colour. Anything else is refused.
export function parseFolderLook(input: unknown): { name?: string; color?: string } | string {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Send { name, color }.";
  const { name, color, ...rest } = input as Record<string, unknown>;
  if (Object.keys(rest).length) return "Only name and color can change.";
  const change: { name?: string; color?: string } = {};
  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 40 || /[\r\n\t]/.test(name)) return "A name is 1 to 40 characters on one line.";
    change.name = name.trim();
  }
  if (color !== undefined) {
    if (typeof color !== "string" || !(SPACE_COLORS as readonly string[]).includes(color.toUpperCase())) return "Pick one of the space colours.";
    change.color = color.toUpperCase();
  }
  if (!change.name && !change.color) return "Nothing to change.";
  return change;
}
