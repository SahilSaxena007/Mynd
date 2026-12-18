import { createHash, randomBytes } from "node:crypto";
import { query, withTransaction } from "./transaction";
import { withOwner } from "./owner";
import { seedFoldersForOwner, STARTER_FOLDERS } from "./seed";

// Accounts and sessions. These are the only queries that run before an owner is in scope:
// they exist to find out who the owner is.
export type User = { id: string; email: string | null; name: string | null; legacyOwner: boolean; testUser: boolean };
const userColumns = `id, email, name, legacy_owner AS "legacyOwner", test_user AS "testUser"`;

export const SESSION_DAYS = 90;
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function getLegacyOwner(): Promise<User> {
  const user = (await query<User>(`SELECT ${userColumns} FROM users WHERE legacy_owner`)).rows[0];
  if (!user) throw new Error("Legacy owner missing: run the migration.");
  return user;
}

export async function getUser(id: string): Promise<User | null> {
  return (await query<User>(`SELECT ${userColumns} FROM users WHERE id = $1`, [id])).rows[0] ?? null;
}

// A new account gets its starter folders in the same transaction, so it is never born empty.
async function createUser(fields: { googleSub: string | null; email: string | null; name: string | null; testUser: boolean }) {
  return withTransaction(async () => {
    const user = (await query<User>(`INSERT INTO users (google_sub, email, name, test_user)
      VALUES ($1, $2, $3, $4) RETURNING ${userColumns}`,
    [fields.googleSub, fields.email, fields.name, fields.testUser])).rows[0];
    await withOwner(user.id, () => seedFoldersForOwner(STARTER_FOLDERS));
    return user;
  });
}

export async function findUserByGoogleSub(sub: string): Promise<User | null> {
  return (await query<User>(`SELECT ${userColumns} FROM users WHERE google_sub = $1`, [sub])).rows[0] ?? null;
}

// Google identity → user. `sub` is Google's stable id; email can change. The legacy vault is
// claimed only by the one email named in OWNER_EMAIL, and only while unclaimed.
export async function findOrCreateGoogleUser(input: { sub: string; email: string; name: string | null },
  ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase()): Promise<User> {
  if (ownerEmail && input.email.toLowerCase() === ownerEmail) {
    // The owner's Google account opens the original vault while it is unclaimed, even if an earlier
    // sign-in (before OWNER_EMAIL was set) gave that Google account a separate, new account. The
    // identity moves to the original vault; the separate account keeps its rows (nothing is deleted)
    // but can't be signed into again, and its sessions end.
    const claimed = await withTransaction(async () => {
      const legacy = (await query<{ id: string }>(`SELECT id FROM users WHERE legacy_owner AND google_sub IS NULL FOR UPDATE`)).rows[0];
      if (!legacy) return null;
      const earlier = (await query<{ id: string }>(`UPDATE users SET google_sub = NULL WHERE google_sub = $1 RETURNING id`, [input.sub])).rows[0];
      if (earlier) await query("UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [earlier.id]);
      return (await query<User>(`UPDATE users SET google_sub = $1, email = $2, name = $3 WHERE id = $4 RETURNING ${userColumns}`,
        [input.sub, input.email, input.name, legacy.id])).rows[0];
    });
    if (claimed) return claimed;
  }
  const existing = (await query<User>(`UPDATE users SET email = $2, name = COALESCE($3, name)
    WHERE google_sub = $1 RETURNING ${userColumns}`, [input.sub, input.email, input.name])).rows[0];
  if (existing) return existing;
  return createUser({ googleSub: input.sub, email: input.email, name: input.name, testUser: false });
}

// Staging only (enforced by the caller): a throwaway account for checking isolation over HTTP.
export function createTestUser(label: string): Promise<User> {
  return createUser({ googleSub: null, email: null, name: label, testUser: true });
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await query(`INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES ($1, $2, now() + make_interval(days => $3))`, [hashToken(token), userId, SESSION_DAYS]);
  return token;
}

export async function findSessionUser(token: string): Promise<User | null> {
  return (await query<User>(`SELECT ${userColumns.replaceAll(/(^|, )(\w)/g, "$1u.$2")} FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()`, [hashToken(token)])).rows[0] ?? null;
}

export async function revokeSession(token: string): Promise<boolean> {
  return (await query("UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
    [hashToken(token)])).rowCount === 1;
}

// The organiser runs per user, for every user: a user with nothing waiting costs no model call and
// still gets a run record, so "Last organised" stays true.
export async function listOrganizeOwners(): Promise<string[]> {
  return (await query<{ id: string }>("SELECT id FROM users ORDER BY created_at, id")).rows.map((row) => row.id);
}
