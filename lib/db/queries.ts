import { insertNoteBlock } from "../organizer/note-body";
import { assertOutsideTransaction, query, withTransaction } from "./transaction";
import { ownerId } from "./owner";
import type { NoteStyle } from "../note-styles";
import type {
  Ask, AskInput, Capture, CaptureInput, Folder, FolderInput, Note, NoteInput,
  NoteMeta, NoteSummary, Rule, RuleInput, ModelCallInput, QuickCall, QuickCallInput, QuickCallResolution, OrganizeRun, OrganizeRunInput,
} from "./types";

export { withTransaction } from "./transaction";
export type { Capture, Folder, Note, NoteMeta, Rule } from "./types";

const captureColumns = `id, body, kind, captured_at AS "capturedAt", device,
  status, processed_at AS "processedAt", created_at AS "createdAt"`;
const folderColumns = `id, name, slug, description, color,
  parent_id AS "parentId", created_at AS "createdAt"`;
const noteMetaColumns = `id, folder_id AS "folderId", title, summary,
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const noteColumns = `${noteMetaColumns}, body`;
const ruleColumns = `id, kind, instruction, active, created_at AS "createdAt"`;

const askColumns = `id, question, answer, answered, citations, input_tokens AS "inputTokens",
  output_tokens AS "outputTokens", cost_usd::float8 AS "costUsd", created_at AS "createdAt"`;

export async function insertAsk(input: AskInput): Promise<Ask> {
  return (await query<Ask>(`INSERT INTO asks
    (question, answer, answered, citations, input_tokens, output_tokens, cost_usd, owner_id)
    VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8) RETURNING ${askColumns}`,
  [input.question, input.answer, input.answered, JSON.stringify(input.citations),
    input.inputTokens, input.outputTokens, input.costUsd, ownerId()])).rows[0];
}

export async function listAsks(limit = 25): Promise<Ask[]> {
  return (await query<Ask>(`SELECT ${askColumns} FROM asks WHERE owner_id = $2
    ORDER BY created_at DESC, id DESC LIMIT $1`, [limit, ownerId()])).rows;
}

export async function insertCapture(input: CaptureInput): Promise<Capture> {
  const result = await query<Capture>(
    `INSERT INTO captures (body, kind, captured_at, device, owner_id) VALUES ($1, $2, $3, $4, $5)
     RETURNING ${captureColumns}`,
    [input.body, input.kind ?? "text", input.capturedAt, input.device ?? null, ownerId()],
  );
  return result.rows[0];
}

export async function getPendingCaptures(limit?: number): Promise<Capture[]> {
  return (await query<Capture>(`SELECT ${captureColumns} FROM captures
    WHERE status = 'pending' AND owner_id = $2 ORDER BY captured_at, id LIMIT $1`, [limit ?? null, ownerId()])).rows;
}

// The organiser's view of what is waiting: meetings are filed by the person once named (B5), never by
// the organiser, so their "Speaker N" turns never reach a note unnamed.
export async function getPendingForOrganize(limit?: number): Promise<Capture[]> {
  return (await query<Capture>(`SELECT ${captureColumns} FROM captures
    WHERE status = 'pending' AND kind <> 'meeting' AND owner_id = $2 ORDER BY captured_at, id LIMIT $1`,
  [limit ?? null, ownerId()])).rows;
}

export async function getCapturesByIds(ids: string[]): Promise<Capture[]> {
  return (await query<Capture>(`SELECT ${captureColumns} FROM captures
    WHERE id = ANY($1::uuid[]) AND owner_id = $2 ORDER BY captured_at, id`, [ids, ownerId()])).rows;
}

export async function skipCaptures(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  return withTransaction(async () => {
    const unique = [...new Set(ids)];
    const { rows } = await query<{ id: string; status: string }>(
      "SELECT id, status FROM captures WHERE id = ANY($1::uuid[]) AND owner_id = $2 FOR UPDATE", [unique, ownerId()]);
    const refused = unique.filter((id) => !rows.some((row) => row.id === id && row.status === "pending"));
    if (refused.length) throw new Error(`Cannot skip captures that are not pending: ${refused.join(", ")}`);
    const result = await query("UPDATE captures SET status = 'skipped' WHERE id = ANY($1::uuid[]) AND status = 'pending' AND owner_id = $2", [unique, ownerId()]);
    return result.rowCount ?? 0;
  });
}

export async function getNotesWithBodies(): Promise<Note[]> {
  return (await query<Note>(`SELECT ${noteColumns} FROM notes WHERE owner_id = $1 ORDER BY created_at, id`, [ownerId()])).rows;
}

const quickCallColumns = `id, capture_id AS "captureId", topic, item_text AS "itemText",
  subject, options, reason, status, created_at AS "createdAt", resolved_at AS "resolvedAt"`;

export async function insertQuickCall(input: QuickCallInput): Promise<QuickCall> {
  // The capture must be this owner's: the INSERT selects nothing otherwise and the call fails.
  const row = (await query<QuickCall>(`INSERT INTO quick_calls (capture_id, topic, item_text, options, reason, subject, owner_id)
    SELECT $1, $2, $3, $4::jsonb, $5, $6, $7 WHERE EXISTS (SELECT 1 FROM captures WHERE id = $1 AND owner_id = $7)
    RETURNING ${quickCallColumns}`,
  [input.captureId, input.topic, input.itemText, JSON.stringify(input.options), input.reason, input.subject, ownerId()])).rows[0];
  if (!row) throw new Error("Capture not found.");
  return row;
}

export async function listOpenQuickCalls(): Promise<QuickCall[]> {
  return (await query<QuickCall>(`SELECT ${quickCallColumns} FROM quick_calls
    WHERE status = 'open' AND owner_id = $1 ORDER BY created_at, id`, [ownerId()])).rows;
}

export const getOpenQuickCalls = listOpenQuickCalls;

export async function resolveQuickCall(id: string, resolution: QuickCallResolution): Promise<
  { ok: true } | { ok: false; reason: "gone" | "conflict" }
> {
  const owner = ownerId();
  return withTransaction(async () => {
    const call = (await query<QuickCall>(
      `SELECT ${quickCallColumns} FROM quick_calls WHERE id = $1 AND owner_id = $2 FOR UPDATE`, [id, owner],
    )).rows[0];
    if (!call) return { ok: false, reason: "gone" };
    if (call.status !== "open") return { ok: false, reason: "conflict" };

    if (resolution.action === "file") {
      let note: Note;
      if ("noteId" in resolution) {
        // Lock before detecting a checklist, so an edit cannot race the append.
        const target = (await query<Note>(
          `SELECT ${noteColumns} FROM notes WHERE id = $1 AND owner_id = $2 FOR UPDATE`, [resolution.noteId, owner],
        )).rows[0];
        if (!target) throw new Response("That note no longer exists. Choose another destination.", { status: 400 });
        note = target;
      } else {
        const folder = (await query<{ id: string }>(
          "SELECT id FROM folders WHERE id = $1 AND owner_id = $2 FOR KEY SHARE", [resolution.folderId, owner],
        )).rows[0];
        if (!folder) throw new Response("That folder no longer exists. Choose another destination.", { status: 400 });
        if (!resolution.newNoteTitle.trim()) throw new Response("A new note needs a title.", { status: 400 });
        note = await createNote({ folderId: folder.id, title: resolution.newNoteTitle, body: "" });
      }
      const checklist = /^\s*[-*+] \[[ xX]\](?:\s|$)/m.test(note.body);
      const written = `${checklist ? "- [ ] " : ""}${call.itemText}`;
      await appendToNote(note.id, written);
      await linkNoteToCapture(note.id, call.captureId);
      // B3: the receipt now shows where the waiting item went.
      await query(`UPDATE capture_items SET note_id = $2, written = $3
        WHERE quick_call_id = $1 AND note_id IS NULL AND owner_id = $4`, [id, note.id, written, owner]);
    }
    await query("UPDATE quick_calls SET status = $2, resolved_at = now() WHERE id = $1 AND owner_id = $3",
      [id, resolution.action === "dismiss" ? "dismissed" : "resolved", owner]);
    return { ok: true };
  });
}

export async function listCaptures(limit = 100): Promise<Capture[]> {
  return (await query<Capture>(`SELECT ${captureColumns} FROM captures WHERE owner_id = $2
    ORDER BY captured_at DESC, id DESC LIMIT $1`, [limit, ownerId()])).rows;
}

export async function markCaptureProcessed(id: string): Promise<void> {
  const result = await query(`UPDATE captures SET status = 'processed',
    processed_at = COALESCE(processed_at, now()) WHERE id = $1 AND status = 'pending' AND owner_id = $2`, [id, ownerId()]);
  if (result.rowCount !== 1) throw new Error("Capture not found or no longer pending.");
}

export async function markCaptureFailed(id: string): Promise<boolean> {
  const result = await query("UPDATE captures SET status = 'failed' WHERE id = $1 AND status = 'pending' AND owner_id = $2", [id, ownerId()]);
  return result.rowCount === 1;
}

export async function countFailedCaptures(): Promise<number> {
  const result = await query<{ count: string }>("SELECT count(*) AS count FROM captures WHERE status = 'failed' AND owner_id = $1", [ownerId()]);
  return Number(result.rows[0].count);
}

export async function insertOrganizeRun(input: OrganizeRunInput): Promise<void> {
  // DM11: fail closed if a caller would let rollback erase the run's history.
  assertOutsideTransaction();
  await query(`INSERT INTO organize_runs (trigger, status, started_at, captures_processed,
    items_filed, items_queued, notes_created, notes_appended, cost_usd, failed_capture_id, error, content_fallbacks, owner_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
  [input.trigger, input.status, input.startedAt, input.capturesProcessed, input.itemsFiled,
    input.itemsQueued, input.notesCreated, input.notesAppended, input.costUsd, input.failedCaptureId, input.error, input.contentFallbacks, ownerId()]);
}

export async function getLastOrganizeRun(): Promise<OrganizeRun | null> {
  return (await query<OrganizeRun>(`SELECT id, trigger, status, started_at AS "startedAt",
    finished_at AS "finishedAt", captures_processed AS "capturesProcessed", items_filed AS "itemsFiled",
    items_queued AS "itemsQueued", notes_created AS "notesCreated", notes_appended AS "notesAppended",
    cost_usd::float8 AS "costUsd", failed_capture_id AS "failedCaptureId", error, content_fallbacks AS "contentFallbacks"
    FROM organize_runs WHERE owner_id = $1 ORDER BY finished_at DESC, id DESC LIMIT 1`, [ownerId()])).rows[0] ?? null;
}

export async function listFolders(): Promise<Folder[]> {
  return (await query<Folder>(`SELECT ${folderColumns} FROM folders WHERE owner_id = $1 ORDER BY name, id`, [ownerId()])).rows;
}

export async function getFolderBySlug(slug: string): Promise<Folder | null> {
  return (await query<Folder>(`SELECT ${folderColumns} FROM folders WHERE slug = $1 AND owner_id = $2`, [slug, ownerId()])).rows[0] ?? null;
}

export async function updateFolderDescription(slug: string, description: string) {
  const owner = ownerId();
  return withTransaction(async () => {
    const previous = (await query<Folder>(`SELECT ${folderColumns} FROM folders WHERE slug = $1 AND owner_id = $2 FOR UPDATE`, [slug, owner])).rows[0];
    if (!previous) throw new Error(`Unknown folder slug: ${slug}`);
    const updated = (await query<Folder>(`UPDATE folders SET description = $2 WHERE slug = $1 AND owner_id = $3 RETURNING ${folderColumns}`,
      [slug, description, owner])).rows[0];
    return { previous, updated };
  });
}

// B10: rename or recolour a space (first run, or later). Its slug (its link) and its filing rule stay
// as they are, so where things are filed doesn't change.
export async function updateFolderLook(id: string, change: { name?: string; color?: string }): Promise<Folder | null> {
  return (await query<Folder>(`UPDATE folders SET name = COALESCE($2, name), color = COALESCE($3, color)
    WHERE id = $1 AND owner_id = $4 RETURNING ${folderColumns}`,
  [id, change.name ?? null, change.color ?? null, ownerId()])).rows[0] ?? null;
}

export async function createFolder(input: FolderInput): Promise<Folder> {
  return (await query<Folder>(`INSERT INTO folders (name, slug, description, color, parent_id, owner_id)
    VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${folderColumns}`,
  [input.name, input.slug, input.description ?? null, input.color ?? null, input.parentId ?? null, ownerId()])).rows[0];
}

export async function getNoteSummaries(): Promise<NoteSummary[]> {
  return (await query<NoteSummary>(`SELECT id, title, summary, folder_id AS "folderId"
    FROM notes WHERE owner_id = $1 ORDER BY created_at, id`, [ownerId()])).rows;
}

// Preserve microseconds: pg's Date parser truncates the save version to milliseconds.
const editableNoteColumns = `id, folder_id AS "folderId", title, summary, body, style,
  created_at AS "createdAt",
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt"`;
type EditableNote = Omit<Note, "updatedAt"> & { updatedAt: string; style: NoteStyle };

export async function getEditableNotes(): Promise<EditableNote[]> {
  return (await query<EditableNote>(`SELECT ${editableNoteColumns} FROM notes WHERE owner_id = $1 ORDER BY created_at, id`, [ownerId()])).rows;
}

export function getNote(id: string): Promise<Note | null>;
export function getNote(id: string, forEditing: true): Promise<EditableNote | null>;
export async function getNote(id: string, forEditing = false): Promise<Note | EditableNote | null> {
  return (await query<Note | EditableNote>(
    `SELECT ${forEditing ? editableNoteColumns : noteColumns} FROM notes WHERE id = $1 AND owner_id = $2`, [id, ownerId()],
  )).rows[0] ?? null;
}

export async function updateNoteBody(id: string, body: string, expectedUpdatedAt: string): Promise<
  | { ok: true; note: EditableNote }
  | { ok: false; reason: "conflict"; note: EditableNote }
  | { ok: false; reason: "missing" }
> {
  const owner = ownerId();
  return withTransaction(async () => {
    const current = (await query<EditableNote>(
      `SELECT ${editableNoteColumns} FROM notes WHERE id = $1 AND owner_id = $2 FOR UPDATE`, [id, owner],
    )).rows[0];
    if (!current) return { ok: false, reason: "missing" };
    if (current.updatedAt !== expectedUpdatedAt) return { ok: false, reason: "conflict", note: current };
    const note = (await query<EditableNote>(`UPDATE notes
      SET body = $2, updated_at = clock_timestamp() WHERE id = $1 AND owner_id = $3 RETURNING ${editableNoteColumns}`,
    [id, body, owner])).rows[0];
    return { ok: true, note };
  });
}

// B4: the style is presentation only, so it never bumps updated_at or conflicts with an open edit.
export async function updateNoteStyle(id: string, style: NoteStyle): Promise<EditableNote | null> {
  return (await query<EditableNote>(`UPDATE notes SET style = $2 WHERE id = $1 AND owner_id = $3
    RETURNING ${editableNoteColumns}`, [id, style, ownerId()])).rows[0] ?? null;
}

export type NoteOrigins = {
  captures: { id: string; body: string; capturedAt: Date; kind: string; meetingTitle: string | null }[];
  related: { id: string; title: string; folderName: string }[];
};

// B4: what a note came from (its captures) and the other notes those captures also fed.
export async function getNoteOrigins(id: string): Promise<NoteOrigins> {
  const owner = ownerId();
  const captures = (await query<NoteOrigins["captures"][number]>(`SELECT c.id, c.body, c.captured_at AS "capturedAt", c.kind,
      m.title AS "meetingTitle"
    FROM note_sources s JOIN captures c ON c.id = s.capture_id AND c.owner_id = $2
    LEFT JOIN meetings m ON m.capture_id = c.id AND m.owner_id = $2
    JOIN notes n ON n.id = s.note_id AND n.owner_id = $2
    WHERE s.note_id = $1 ORDER BY c.captured_at DESC, c.id LIMIT 20`, [id, owner])).rows;
  const related = (await query<NoteOrigins["related"][number]>(`SELECT DISTINCT n.id, n.title, f.name AS "folderName"
    FROM note_sources mine JOIN note_sources theirs ON theirs.capture_id = mine.capture_id AND theirs.note_id <> mine.note_id
    JOIN notes n ON n.id = theirs.note_id AND n.owner_id = $2 JOIN folders f ON f.id = n.folder_id AND f.owner_id = $2
    JOIN notes me ON me.id = mine.note_id AND me.owner_id = $2
    WHERE mine.note_id = $1 ORDER BY f.name, n.title LIMIT 20`, [id, owner])).rows;
  return { captures, related };
}

export async function countOpenQuickCalls(): Promise<number> {
  const result = await query<{ count: string }>("SELECT count(*) AS count FROM quick_calls WHERE status = 'open' AND owner_id = $1", [ownerId()]);
  return Number(result.rows[0].count);
}

export async function getVault(): Promise<{ folders: Folder[]; notes: NoteMeta[] }> {
  const folders = await listFolders();
  const notes = (await query<NoteMeta>(`SELECT ${noteMetaColumns} FROM notes WHERE owner_id = $1 ORDER BY created_at, id`, [ownerId()])).rows;
  return { folders, notes };
}

export async function createNote(input: NoteInput): Promise<Note> {
  // The (folder_id, owner_id) foreign key refuses a folder that belongs to someone else.
  return (await query<Note>(`INSERT INTO notes (folder_id, title, summary, body, owner_id)
    VALUES ($1, $2, $3, $4, $5) RETURNING ${noteColumns}`,
  [input.folderId, input.title, input.summary ?? null, input.body, ownerId()])).rows[0];
}

// Stage 3 holds the target row lock in the run transaction before calling this.
export async function insertIntoNote(id: string, section: string, block: string): Promise<Note> {
  const current = await getNote(id);
  if (!current) throw new Error("Note not found.");
  const { newBody } = insertNoteBlock(current.body, section, block);
  const result = await query<Note>(`UPDATE notes SET body = $2, updated_at = clock_timestamp()
    WHERE id = $1 AND owner_id = $3 RETURNING ${noteColumns}`, [id, newBody, ownerId()]);
  if (!result.rows[0]) throw new Error("Note not found.");
  return result.rows[0];
}

export async function appendToNote(id: string, block: string): Promise<Note> {
  // Atomic SQL concatenation preserves all prior bytes, including concurrent appends.
  const result = await query<Note>(`UPDATE notes
    SET body = body || E'\n' || $2, updated_at = clock_timestamp()
    WHERE id = $1 AND owner_id = $3 RETURNING ${noteColumns}`, [id, block, ownerId()]);
  if (!result.rows[0]) throw new Error("Note not found.");
  return result.rows[0];
}

export async function linkNoteToCapture(noteId: string, captureId: string): Promise<void> {
  // note_sources has no owner column: it may only link a note and a capture that are both this owner's.
  const owner = ownerId();
  const owned = await query<{ ok: boolean }>(`SELECT EXISTS (SELECT 1 FROM notes WHERE id = $1 AND owner_id = $3)
    AND EXISTS (SELECT 1 FROM captures WHERE id = $2 AND owner_id = $3) AS ok`, [noteId, captureId, owner]);
  if (!owned.rows[0]?.ok) throw new Error("Note or capture not found.");
  await query(`INSERT INTO note_sources (note_id, capture_id) VALUES ($1, $2)
    ON CONFLICT (note_id, capture_id) DO NOTHING`, [noteId, captureId]);
}

export async function listActiveRules(): Promise<Rule[]> {
  return (await query<Rule>(`SELECT ${ruleColumns} FROM rules
    WHERE active = true AND owner_id = $1 ORDER BY created_at, id`, [ownerId()])).rows;
}

export async function createRule(input: RuleInput): Promise<Rule> {
  if (!input.instruction.trim()) throw new Error("Rule cannot be blank.");
  return (await query<Rule>(`INSERT INTO rules (kind, instruction, owner_id)
    VALUES ($1, $2, $3) RETURNING ${ruleColumns}`, [input.kind, input.instruction, ownerId()])).rows[0];
}

export async function setRuleActive(id: string, active: boolean): Promise<boolean> {
  return (await query("UPDATE rules SET active = $2 WHERE id = $1 AND owner_id = $3", [id, active, ownerId()])).rowCount === 1;
}

export async function insertModelCall(input: ModelCallInput): Promise<void> {
  await query(`INSERT INTO model_calls
    (job, model, input_tokens, output_tokens, cached_tokens, est_cost_usd, thinking_tokens, owner_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
  [input.job, input.model, input.inputTokens, input.outputTokens, input.cachedTokens, input.estCostUsd, input.thinkingTokens, ownerId()]);
}

const todayStart = `(date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`;

// The whole service's calls today (DAILY_CALL_CAP). Deliberately unscoped: it is a global budget
// and returns only a count, never a row.
export async function countModelCallsToday(): Promise<number> {
  const { rows } = await query<{ count: string }>(`SELECT count(*) AS count FROM model_calls
    WHERE created_at >= ${todayStart} AND created_at < ${todayStart} + interval '24 hours'`);
  return Number(rows[0].count);
}

// This owner's calls today (USER_DAILY_CALL_CAP), so one user cannot spend everyone's day.
export async function countOwnerModelCallsToday(): Promise<number> {
  const { rows } = await query<{ count: string }>(`SELECT count(*) AS count FROM model_calls
    WHERE owner_id = $1 AND created_at >= ${todayStart} AND created_at < ${todayStart} + interval '24 hours'`, [ownerId()]);
  return Number(rows[0].count);
}

export async function sumModelCostToday(): Promise<number> {
  const { rows } = await query<{ total: string }>(`SELECT COALESCE(sum(est_cost_usd), 0) AS total
    FROM model_calls WHERE owner_id = $1 AND created_at >= ${todayStart}
    AND created_at < ${todayStart} + interval '24 hours'`, [ownerId()]);
  return Number(rows[0].total);
}
