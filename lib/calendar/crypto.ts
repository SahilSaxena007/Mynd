import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// B7: a calendar refresh token is stored only encrypted (AES-256-GCM). The key comes from
// CALENDAR_TOKEN_KEY if set, else is derived (HKDF) from GOOGLE_CLIENT_SECRET, which the server
// already holds and the database never sees. Rotating either means people reconnect their calendar.
function key(): Buffer {
  const secret = process.env.CALENDAR_TOKEN_KEY?.trim() || process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!secret) throw new Error("No key for calendar tokens.");
  return Buffer.from(hkdfSync("sha256", secret, "mynd", "calendar-refresh-token-v1", 32));
}

export function sealToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function openToken(sealed: string): string {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body) throw new Error("Unreadable calendar token.");
  const secret = key();
  try {
    const decipher = createDecipheriv("aes-256-gcm", secret, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    // Tampered, corrupt, or sealed under a key that has since changed: the person reconnects.
    throw new Error("Unreadable calendar token.");
  }
}
