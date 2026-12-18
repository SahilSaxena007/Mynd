// B6: which open to-dos are due soon, read from the words of the to-do itself ("call Dan Friday",
// "renew passport by Dec 20", "tomorrow"). No model: a to-do with no day in it is simply not "due".
// `offset` is days from today (negative = past). Only today ±1 week counts.
export type Due = { offset: number; label: string };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_MS = 86_400_000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const daysBetween = (from: Date, to: Date) => Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);

export function dueLabel(offset: number, now: Date): string {
  if (offset < 0) return "Overdue";
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  const day = new Date(startOfDay(now).getTime() + offset * DAY_MS + DAY_MS / 2);
  return day.toLocaleDateString("en-GB", { weekday: "long" });
}

export function dueOf(text: string, now: Date): Due | null {
  // Only the words: no link targets, code or marks.
  const words = text.toLowerCase().replace(/\]\([^)]*\)|`[^`]*`/g, " ");
  const found: number[] = [];
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(words)) found.push(0);
  if (/\btomorrow\b/.test(words)) found.push(1);
  if (/\byesterday\b/.test(words)) found.push(-1);
  const month = MONTHS.join("|");
  const dates = [
    ...words.matchAll(new RegExp(`\\b(${month})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "g")).map((m) => [m[1], m[2]]),
    ...words.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${month})[a-z]*\\b`, "g")).map((m) => [m[2], m[1]]),
  ];
  for (const [name, dayText] of dates) {
    const day = Number(dayText);
    if (day < 1 || day > 31) continue;
    let date = new Date(now.getFullYear(), MONTHS.indexOf(name), day);
    // A date more than two months back means next year's (a to-do written in December for January).
    if (daysBetween(now, date) < -60) date = new Date(now.getFullYear() + 1, MONTHS.indexOf(name), day);
    found.push(daysBetween(now, date));
  }
  // A weekday only counts when no date is written: "Monday 4 Jan" is the 4th, not this Monday.
  if (!dates.length && !/\bnext week\b/.test(words)) {
    WEEKDAYS.forEach((name, index) => {
      if (new RegExp(`\\b(${name}|${name.slice(0, 3)})\\b`).test(words)) found.push((index - now.getDay() + 7) % 7);
    });
  }
  const near = found.filter((offset) => offset >= -14 && offset <= 7);
  if (!near.length) return null;
  const offset = Math.min(...near);
  return { offset, label: dueLabel(offset, now) };
}

// A stable pick per day, so the idea brought back stays the same all day and changes tomorrow.
export function pickForDay(day: string, count: number): number {
  let hash = 2166136261;
  for (const char of day) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return count ? hash % count : -1;
}
