// B7: local wall-clock times. A proposal keeps 'YYYY-MM-DDTHH:MM' plus an IANA time zone, and Google
// is given both, so no offset maths happens here beyond reading "now" in that zone.
export const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export function validTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function localNow(zone: string, now = new Date()): { date: string; time: string; weekday: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, weekday: parts.weekday };
}

// A real calendar date and time ("2026-02-30T25:00" is not).
export function validLocal(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = LOCAL.exec(value);
  if (!match) return false;
  const [, y, mo, d, h, mi] = match.map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
    && date.getUTCHours() === h && date.getUTCMinutes() === mi;
}

// Wall-clock arithmetic on the naive local time (Google applies the zone).
export function addMinutesLocal(local: string, minutes: number): string {
  const [, y, mo, d, h, mi] = LOCAL.exec(local)!.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, mi) + minutes * 60_000).toISOString().slice(0, 16);
}

// Whole days from one local date to another ('YYYY-MM-DD').
export function daysFrom(fromDate: string, toDate: string): number {
  const at = (value: string) => Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)));
  return Math.round((at(toDate) - at(fromDate)) / 86_400_000);
}

export function describeLocal(local: string): string {
  const [, y, mo, d, h, mi] = LOCAL.exec(local)!.map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi));
  return date.toLocaleString("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short",
    hour: "numeric", minute: "2-digit", hour12: true });
}
