import { query } from "./transaction";

// Test-only SQL for the beta slices' checks (B3, B4, B6), kept in lib/db/ like every other query.
// Used only inside an isolated check schema (organize-check-support), never against a real vault.
export async function insertCheckUser(id: string): Promise<void> {
  await query("INSERT INTO users (id) VALUES ($1)", [id]);
}

export async function countSourceLinks(noteId: string, captureId: string): Promise<number> {
  return (await query<{ count: number }>("SELECT count(*)::int AS count FROM note_sources WHERE note_id = $1 AND capture_id = $2",
    [noteId, captureId])).rows[0].count;
}

export async function countAllCaptureItems(): Promise<number> {
  return (await query<{ count: number }>("SELECT count(*)::int AS count FROM capture_items")).rows[0].count;
}

// Bypasses the API's check so the database's own constraint can be shown to refuse it.
export async function forceNoteStyle(noteId: string, style: string): Promise<void> {
  await query("UPDATE notes SET style = $2 WHERE id = $1", [noteId, style]);
}

// Makes a note look untouched for `days`, and a capture filed `days` ago, for Today's checks.
export async function ageNote(noteId: string, days: number): Promise<void> {
  await query("UPDATE notes SET updated_at = now() - make_interval(days => $2) WHERE id = $1", [noteId, days]);
}
export async function ageCaptureFiling(captureId: string, days: number): Promise<void> {
  await query("UPDATE captures SET processed_at = now() - make_interval(days => $2) WHERE id = $1", [captureId, days]);
}

// B7: an account signed in with Google, a consent request left to expire, and an approval left
// half-done by a crash two minutes ago.
export async function setCheckUserGoogle(id: string, sub: string, email: string): Promise<void> {
  await query("UPDATE users SET google_sub = $2, email = $3 WHERE id = $1", [id, sub, email]);
}
export async function expireOAuthRequest(stateHash: string): Promise<void> {
  await query("UPDATE oauth_requests SET expires_at = now() - interval '1 second' WHERE state_hash = $1", [stateHash]);
}
export async function strandApproval(proposalId: string): Promise<void> {
  await query("UPDATE calendar_proposals SET status = 'approving', decided_at = now() - interval '3 minutes' WHERE id = $1", [proposalId]);
}
