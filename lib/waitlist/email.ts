// Plain-code validation for the waitlist. Deliberately strict and boring: one address, printable
// ASCII, a dot in the domain, RFC length limits. Anything odd is refused rather than stored.
const shape = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normaliseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  const at = email.lastIndexOf("@");
  if (at < 1 || at > 64) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (!/\.[a-z]{2,}$/.test(domain) && !/\.xn--[a-z0-9-]+$/.test(domain)) return null;
  return shape.test(email) ? email : null;
}

// Where the sign-up came from (?ref=outreach), so batches can be told apart. Never free text.
export function normaliseSource(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const source = value.trim().toLowerCase();
  return /^[a-z0-9-]{1,32}$/.test(source) ? source : null;
}
