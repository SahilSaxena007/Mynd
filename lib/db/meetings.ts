import { query, withTransaction } from "./transaction";
import { ownerId } from "./owner";
import { createNote, linkNoteToCapture } from "./queries";
import { recordCaptureItem } from "./receipts";
import type { Speakers } from "../meetings/transcript";

// B5. A meeting is keyed by its capture's id. The meetings row is made the first time it is named.
export type MeetingPoint = { text: string; quote: string; who?: string };
export type MeetingListItem = {
  id: string; capturedAt: Date; title: string; named: boolean; summarized: boolean; filed: boolean; noteId: string | null;
};
export type Meeting = MeetingListItem & {
  body: string; speakers: Speakers; summary: string | null; decisions: MeetingPoint[]; todos: MeetingPoint[];
  knownNames: string[];
};

const listColumns = `c.id, c.captured_at AS "capturedAt", COALESCE(m.title, '') AS title,
  m.named_at IS NOT NULL AS named, m.summarized_at IS NOT NULL AS summarized,
  m.filed_at IS NOT NULL OR c.status = 'processed' AS filed, m.note_id AS "noteId"`;

export async function listMeetings(limit = 50): Promise<MeetingListItem[]> {
  const owner = ownerId();
  return (await query<MeetingListItem>(`SELECT ${listColumns}
    FROM captures c LEFT JOIN meetings m ON m.capture_id = c.id AND m.owner_id = $1
    WHERE c.owner_id = $1 AND c.kind = 'meeting' ORDER BY c.captured_at DESC, c.id DESC LIMIT $2`, [owner, limit])).rows;
}

export async function getMeeting(id: string): Promise<Meeting | null> {
  const owner = ownerId();
  const row = (await query<Omit<Meeting, "knownNames">>(`SELECT ${listColumns}, c.body,
      COALESCE(m.speakers, '{}'::jsonb) AS speakers, m.summary,
      COALESCE(m.decisions, '[]'::jsonb) AS decisions, COALESCE(m.todos, '[]'::jsonb) AS todos
    FROM captures c LEFT JOIN meetings m ON m.capture_id = c.id AND m.owner_id = $2
    WHERE c.id = $1 AND c.owner_id = $2 AND c.kind = 'meeting'`, [id, owner])).rows[0];
  if (!row) return null;
  // Names this person has used before, for one-tap naming. Their own words, never guessed.
  const knownNames = (await query<{ name: string }>(`SELECT DISTINCT value AS name
    FROM meetings, jsonb_each_text(speakers) WHERE owner_id = $1 AND capture_id <> $2 ORDER BY value LIMIT 30`,
  [owner, id])).rows.map((entry) => entry.name);
  return { ...row, knownNames };
}

export type NameResult = { ok: true } | { ok: false; reason: "gone" | "filed" };

// Naming (or renaming) clears any summary written for the old names.
export async function nameMeeting(id: string, title: string, speakers: Speakers): Promise<NameResult> {
  const owner = ownerId();
  return withTransaction(async () => {
    const capture = (await query<{ status: string }>(`SELECT status FROM captures
      WHERE id = $1 AND owner_id = $2 AND kind = 'meeting' FOR UPDATE`, [id, owner])).rows[0];
    if (!capture) return { ok: false, reason: "gone" };
    if (capture.status === "processed") return { ok: false, reason: "filed" };
    await query(`INSERT INTO meetings (capture_id, title, speakers, named_at, owner_id)
      VALUES ($1, $2, $3::jsonb, now(), $4)
      ON CONFLICT (capture_id) DO UPDATE SET title = EXCLUDED.title, speakers = EXCLUDED.speakers, named_at = now(),
        summary = NULL, decisions = '[]', todos = '[]', summarized_at = NULL
      WHERE meetings.owner_id = $4 AND meetings.filed_at IS NULL`,
    [id, title, JSON.stringify(speakers), owner]);
    return { ok: true };
  });
}

export async function saveMeetingSummary(id: string, summary: string, decisions: MeetingPoint[], todos: MeetingPoint[]): Promise<boolean> {
  const result = await query(`UPDATE meetings SET summary = $2, decisions = $3::jsonb, todos = $4::jsonb, summarized_at = now()
    WHERE capture_id = $1 AND owner_id = $5 AND named_at IS NOT NULL AND filed_at IS NULL`,
  [id, summary, JSON.stringify(decisions), JSON.stringify(todos), ownerId()]);
  return result.rowCount === 1;
}

export function meetingNoteBody(summary: string, decisions: MeetingPoint[], todos: MeetingPoint[]): { body: string; blocks: { quote: string; block: string }[] } {
  const blocks: { quote: string; block: string }[] = [];
  const parts = [summary.trim()];
  if (decisions.length) {
    parts.push(["## Decisions", ...decisions.map((point) => {
      const block = `- ${point.text.trim()}`;
      blocks.push({ quote: point.quote, block });
      return block;
    })].join("\n"));
  }
  if (todos.length) {
    parts.push(["## To-dos", ...todos.map((point) => {
      const block = `- [ ] ${point.text.trim()}${point.who ? ` (${point.who})` : ""}`;
      blocks.push({ quote: point.quote, block });
      return block;
    })].join("\n"));
  }
  return { body: parts.join("\n\n"), blocks };
}

export type FileResult = { ok: true; noteId: string } | { ok: false; reason: "gone" | "not_ready" | "filed" | "no_folder" };

// One transaction: the meeting note (summary, decisions, to-dos), its provenance, a receipt row per
// decision and to-do, and the capture marked filed. All or nothing.
export async function fileMeeting(id: string, folderId: string, dateLabel: string): Promise<FileResult> {
  const owner = ownerId();
  return withTransaction(async () => {
    const meeting = (await query<{ title: string; summary: string | null; decisions: MeetingPoint[]; todos: MeetingPoint[]; filed: boolean; status: string }>(
      `SELECT m.title, m.summary, m.decisions, m.todos, m.filed_at IS NOT NULL AS filed, c.status
       FROM meetings m JOIN captures c ON c.id = m.capture_id AND c.owner_id = $2
       WHERE m.capture_id = $1 AND m.owner_id = $2 FOR UPDATE OF m, c`, [id, owner])).rows[0];
    if (!meeting) return { ok: false, reason: "gone" };
    if (meeting.filed || meeting.status === "processed") return { ok: false, reason: "filed" };
    if (!meeting.summary) return { ok: false, reason: "not_ready" };
    const folder = (await query<{ id: string }>("SELECT id FROM folders WHERE id = $1 AND owner_id = $2 FOR KEY SHARE",
      [folderId, owner])).rows[0];
    if (!folder) return { ok: false, reason: "no_folder" };
    const { body, blocks } = meetingNoteBody(meeting.summary, meeting.decisions, meeting.todos);
    const title = `${meeting.title.trim() || "Meeting"} · ${dateLabel}`.slice(0, 200);
    const note = await createNote({ folderId: folder.id, title, summary: meeting.summary.split(/(?<=[.!?])\s/)[0], body });
    await linkNoteToCapture(note.id, id);
    for (const [index, entry] of blocks.entries()) {
      await recordCaptureItem({ captureId: id, position: index + 1, itemText: entry.quote, noteId: note.id,
        section: "", written: entry.block, quickCallId: null });
    }
    await query(`UPDATE captures SET status = 'processed', processed_at = now() WHERE id = $1 AND owner_id = $2`, [id, owner]);
    await query(`UPDATE meetings SET filed_at = now(), note_id = $2 WHERE capture_id = $1 AND owner_id = $3`, [id, note.id, owner]);
    return { ok: true, noteId: note.id };
  });
}

export async function countUnnamedMeetings(): Promise<number> {
  const owner = ownerId();
  return (await query<{ count: number }>(`SELECT count(*)::int AS count FROM captures c
    LEFT JOIN meetings m ON m.capture_id = c.id AND m.owner_id = $1
    WHERE c.owner_id = $1 AND c.kind = 'meeting' AND c.status = 'pending' AND m.named_at IS NULL`, [owner])).rows[0].count;
}
