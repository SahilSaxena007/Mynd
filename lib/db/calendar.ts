import { query, withTransaction } from "./transaction";
import { ownerId } from "./owner";

// B7: Google Calendar. Connections (refresh token sealed by lib/calendar/crypto.ts), the one-use
// requests that bind a consent round-trip to the account that started it, and booking proposals.
// The calendar is written only from an approved proposal (lib/calendar/book.ts).

export async function createCalendarRequest(stateHash: string): Promise<void> {
  await query(`INSERT INTO oauth_requests (owner_id, state_hash, purpose, expires_at)
    VALUES ($1, $2, 'calendar', now() + interval '10 minutes')`, [ownerId(), stateHash]);
}

// Runs before an owner is in scope: it is how the callback learns whose request this was. One use.
export async function claimCalendarRequest(stateHash: string): Promise<string | null> {
  return (await query<{ ownerId: string }>(`UPDATE oauth_requests SET used_at = now()
    WHERE state_hash = $1 AND purpose = 'calendar' AND used_at IS NULL AND expires_at > now()
    RETURNING owner_id AS "ownerId"`, [stateHash])).rows[0]?.ownerId ?? null;
}

export async function getOwnerGoogleAccount(): Promise<{ googleSub: string | null; email: string | null }> {
  return (await query<{ googleSub: string | null; email: string | null }>(`SELECT google_sub AS "googleSub", email
    FROM users WHERE id = $1`, [ownerId()])).rows[0] ?? { googleSub: null, email: null };
}

export type CalendarConnection = { id: string; googleEmail: string; sealedToken: string; connectedAt: Date };

export async function getCalendarConnection(): Promise<CalendarConnection | null> {
  return (await query<CalendarConnection>(`SELECT id, google_email AS "googleEmail", refresh_token_enc AS "sealedToken",
      connected_at AS "connectedAt"
    FROM calendar_connections WHERE owner_id = $1 AND revoked_at IS NULL`, [ownerId()])).rows[0] ?? null;
}

// A new connection supersedes the old one in the same transaction (at most one live per owner).
export async function saveCalendarConnection(googleEmail: string, sealedToken: string, scope: string): Promise<void> {
  const owner = ownerId();
  await withTransaction(async () => {
    await query(`UPDATE calendar_connections SET revoked_at = now() WHERE owner_id = $1 AND revoked_at IS NULL`, [owner]);
    await query(`INSERT INTO calendar_connections (owner_id, google_email, refresh_token_enc, scope)
      VALUES ($1, $2, $3, $4)`, [owner, googleEmail, sealedToken, scope]);
  });
}

export async function revokeCalendarConnection(): Promise<boolean> {
  return ((await query(`UPDATE calendar_connections SET revoked_at = now() WHERE owner_id = $1 AND revoked_at IS NULL`,
    [ownerId()])).rowCount ?? 0) > 0;
}

export type Attendee = { name: string; email: string };
export type ProposalStatus = "proposed" | "approving" | "approved" | "dismissed";
export type Proposal = {
  id: string; request: string; answer: string | null; title: string; startLocal: string | null;
  durationMinutes: number; timeZone: string; attendees: Attendee[]; sendInvites: boolean; question: string | null;
  status: ProposalStatus; googleEventId: string | null; createdAt: Date;
};
export type ProposalFields = {
  title: string; startLocal: string | null; durationMinutes: number; attendees: Attendee[]; sendInvites: boolean;
  question: string | null;
};

const proposalColumns = `id, request, answer, title, start_local AS "startLocal", duration_minutes AS "durationMinutes",
  time_zone AS "timeZone", attendees, send_invites AS "sendInvites", question, status, google_event_id AS "googleEventId",
  created_at AS "createdAt"`;

export async function createProposal(request: string, timeZone: string, fields: ProposalFields): Promise<Proposal> {
  return (await query<Proposal>(`INSERT INTO calendar_proposals (owner_id, request, time_zone, title, start_local,
      duration_minutes, attendees, send_invites, question)
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9) RETURNING ${proposalColumns}`,
  [ownerId(), request, timeZone, fields.title, fields.startLocal, fields.durationMinutes,
    JSON.stringify(fields.attendees), fields.sendInvites, fields.question])).rows[0];
}

export async function getProposal(id: string): Promise<Proposal | null> {
  return (await query<Proposal>(`SELECT ${proposalColumns} FROM calendar_proposals WHERE id = $1 AND owner_id = $2`,
    [id, ownerId()])).rows[0] ?? null;
}

export async function listOpenProposals(): Promise<Proposal[]> {
  return (await query<Proposal>(`SELECT ${proposalColumns} FROM calendar_proposals
    WHERE owner_id = $1 AND status IN ('proposed', 'approving') ORDER BY created_at DESC LIMIT 10`, [ownerId()])).rows;
}

// The answer to the one follow-up question, and the proposal re-read with it. Only while proposed,
// and only once: a proposal that already has an answer takes no second one.
export async function answerProposal(id: string, answer: string, fields: ProposalFields): Promise<Proposal | null> {
  return (await query<Proposal>(`UPDATE calendar_proposals SET answer = $3, title = $4, start_local = $5,
      duration_minutes = $6, attendees = $7::jsonb, send_invites = $8, question = NULL
    WHERE id = $1 AND owner_id = $2 AND status = 'proposed' AND answer IS NULL RETURNING ${proposalColumns}`,
  [id, ownerId(), answer, fields.title, fields.startLocal, fields.durationMinutes, JSON.stringify(fields.attendees),
    fields.sendInvites])).rows[0] ?? null;
}

// The person's own changes before approving (time, length, title, people, invites).
export async function editProposal(id: string, fields: Omit<ProposalFields, "question">): Promise<Proposal | null> {
  return (await query<Proposal>(`UPDATE calendar_proposals SET title = $3, start_local = $4, duration_minutes = $5,
      attendees = $6::jsonb, send_invites = $7, question = NULL
    WHERE id = $1 AND owner_id = $2 AND status = 'proposed' RETURNING ${proposalColumns}`,
  [id, ownerId(), fields.title, fields.startLocal, fields.durationMinutes, JSON.stringify(fields.attendees),
    fields.sendInvites])).rows[0] ?? null;
}

// The approval tap. Moves a complete proposal to 'approving' so a second tap finds nothing to do; one
// left 'approving' by a crash may be retried after two minutes (the event id is fixed, so a retry
// cannot make a second event).
export async function beginApproval(id: string): Promise<Proposal | null> {
  return (await query<Proposal>(`UPDATE calendar_proposals SET status = 'approving', decided_at = now()
    WHERE id = $1 AND owner_id = $2 AND start_local IS NOT NULL AND btrim(title) <> ''
      AND (status = 'proposed' OR (status = 'approving' AND decided_at < now() - interval '2 minutes'))
    RETURNING ${proposalColumns}`, [id, ownerId()])).rows[0] ?? null;
}

export async function finishApproval(id: string, googleEventId: string): Promise<void> {
  await query(`UPDATE calendar_proposals SET status = 'approved', google_event_id = $3, decided_at = now()
    WHERE id = $1 AND owner_id = $2 AND status = 'approving'`, [id, ownerId(), googleEventId]);
}

export async function abortApproval(id: string): Promise<void> {
  await query(`UPDATE calendar_proposals SET status = 'proposed', decided_at = NULL
    WHERE id = $1 AND owner_id = $2 AND status = 'approving'`, [id, ownerId()]);
}

export async function dismissProposal(id: string): Promise<boolean> {
  return ((await query(`UPDATE calendar_proposals SET status = 'dismissed', decided_at = now()
    WHERE id = $1 AND owner_id = $2 AND status = 'proposed'`, [id, ownerId()])).rowCount ?? 0) > 0;
}

// Meeting prep: up to three notes that name the people or the subject of an upcoming call.
export async function findNotesMentioning(terms: string[], limit = 3): Promise<{ id: string; title: string }[]> {
  const patterns = [...new Set(terms.map((term) => term.trim().toLowerCase()).filter((term) => term.length >= 3))]
    .slice(0, 12).map((term) => `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  if (!patterns.length) return [];
  return (await query<{ id: string; title: string }>(`SELECT id, title FROM notes
    WHERE owner_id = $1 AND (title ILIKE ANY($2) OR body ILIKE ANY($2))
    ORDER BY (title ILIKE ANY($2)) DESC, updated_at DESC LIMIT $3`, [ownerId(), patterns, limit])).rows;
}
