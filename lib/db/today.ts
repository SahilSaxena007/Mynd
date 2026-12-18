import { query } from "./transaction";
import { ownerId } from "./owner";
import { pickForDay } from "../today/due";

// B6: the two parts of Today the server picks: what was filed since a moment (the receipt rows,
// B3), and one note from weeks ago brought back. To-dos are read on the device from the vault.
export type FiledItem = {
  captureId: string; capturedAt: Date; text: string;
  noteId: string | null; noteTitle: string | null; folderName: string | null; waiting: boolean;
};
export type Resurfaced = { id: string; title: string; excerpt: string; folderName: string; updatedAt: Date } | null;

export async function getFiledSince(since: Date): Promise<{ items: FiledItem[]; captures: number }> {
  const owner = ownerId();
  const items = (await query<FiledItem>(`SELECT c.id AS "captureId", c.captured_at AS "capturedAt", i.item_text AS text,
      n.id AS "noteId", n.title AS "noteTitle", f.name AS "folderName",
      (i.note_id IS NULL AND q.status = 'open') AS waiting
    FROM capture_items i JOIN captures c ON c.id = i.capture_id AND c.owner_id = $2
    LEFT JOIN notes n ON n.id = i.note_id AND n.owner_id = $2
    LEFT JOIN folders f ON f.id = n.folder_id AND f.owner_id = $2
    LEFT JOIN quick_calls q ON q.id = i.quick_call_id AND q.owner_id = $2
    WHERE i.owner_id = $2 AND c.processed_at >= $1
    ORDER BY c.captured_at DESC, i.position LIMIT 40`, [since, owner])).rows;
  const captures = (await query<{ count: number }>(`SELECT count(*)::int AS count FROM captures
    WHERE owner_id = $2 AND status = 'processed' AND processed_at >= $1`, [since, owner])).rows[0].count;
  return { items, captures };
}

export const RESURFACE_AFTER_DAYS = 14;

// One note untouched for two weeks or more, the same one all day. Ideas first: that folder is where
// forgotten thoughts live; any other note if there are no old ideas.
export async function getResurfaced(day: string): Promise<Resurfaced> {
  const rows = (await query<NonNullable<Resurfaced> & { idea: boolean }>(`SELECT n.id, n.title,
      left(n.body, 600) AS excerpt, f.name AS "folderName", n.updated_at AS "updatedAt", f.slug = 'ideas' AS idea
    FROM notes n JOIN folders f ON f.id = n.folder_id AND f.owner_id = $1
    WHERE n.owner_id = $1 AND n.updated_at < now() - make_interval(days => $2) AND btrim(n.body) <> ''
    ORDER BY n.id`, [ownerId(), RESURFACE_AFTER_DAYS])).rows;
  const pool = rows.some((row) => row.idea) ? rows.filter((row) => row.idea) : rows;
  const pick = pool[pickForDay(day, pool.length)];
  if (!pick) return null;
  const { idea: _idea, ...note } = pick;
  void _idea;
  return note;
}
