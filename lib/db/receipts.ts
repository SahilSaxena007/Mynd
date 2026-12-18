import { query, withTransaction } from "./transaction";
import { ownerId } from "./owner";
import { appendToNote, createNote, linkNoteToCapture } from "./queries";
import { removeBlockOnce, titleFromItem } from "../receipt/remove-block";

// B3: the receipt. Rows are written inside the organise run's transaction (stage 3), so a receipt
// exists exactly when its filing does.
export type CaptureItemInput = {
  captureId: string; position: number; itemText: string;
  noteId: string | null; section: string; written: string | null; quickCallId: string | null;
};

export async function recordCaptureItem(input: CaptureItemInput): Promise<void> {
  // Both ends must be this owner's: the INSERT selects nothing otherwise and the call fails.
  const owner = ownerId();
  const row = await query(`INSERT INTO capture_items
    (capture_id, position, item_text, note_id, section, written, quick_call_id, owner_id)
    SELECT $1, $2, $3, $4, $5, $6, $7, $8
    WHERE EXISTS (SELECT 1 FROM captures WHERE id = $1 AND owner_id = $8)
      AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM notes WHERE id = $4 AND owner_id = $8))
      AND ($7::uuid IS NULL OR EXISTS (SELECT 1 FROM quick_calls WHERE id = $7 AND owner_id = $8))
    RETURNING id`,
  [input.captureId, input.position, input.itemText, input.noteId, input.section, input.written,
    input.quickCallId, owner]);
  if (!row.rowCount) throw new Error("Capture, note or Quick Call not found.");
}

export type ReceiptItem = {
  id: string; position: number; text: string;
  destination:
    | { kind: "note"; noteId: string; noteTitle: string; folderId: string; folderName: string; section: string; moved: boolean }
    | { kind: "waiting"; quickCallId: string }
    | { kind: "dismissed" };
};
export type Receipt = {
  capture: { id: string; body: string; capturedAt: Date; status: string };
  items: ReceiptItem[];
  // Captures filed before B3 have no item rows: only the notes they reached are known.
  earlierNotes: { noteId: string; noteTitle: string; folderName: string }[];
};

export async function getReceipt(captureId: string): Promise<Receipt | null> {
  const owner = ownerId();
  const capture = (await query<Receipt["capture"]>(`SELECT id, body, captured_at AS "capturedAt", status
    FROM captures WHERE id = $1 AND owner_id = $2`, [captureId, owner])).rows[0];
  if (!capture) return null;
  const rows = (await query<{
    id: string; position: number; text: string; noteId: string | null; noteTitle: string | null;
    folderId: string | null; folderName: string | null; section: string; moved: boolean;
    quickCallId: string | null; quickCallStatus: string | null;
  }>(`SELECT i.id, i.position, i.item_text AS text, i.note_id AS "noteId", n.title AS "noteTitle",
      f.id AS "folderId", f.name AS "folderName", i.section, i.moved_at IS NOT NULL AS moved,
      i.quick_call_id AS "quickCallId", q.status AS "quickCallStatus"
    FROM capture_items i
    LEFT JOIN notes n ON n.id = i.note_id AND n.owner_id = $2
    LEFT JOIN folders f ON f.id = n.folder_id AND f.owner_id = $2
    LEFT JOIN quick_calls q ON q.id = i.quick_call_id AND q.owner_id = $2
    WHERE i.capture_id = $1 AND i.owner_id = $2 ORDER BY i.position`, [captureId, owner])).rows;
  const items: ReceiptItem[] = rows.map((row) => ({
    id: row.id, position: row.position, text: row.text,
    destination: row.noteId && row.noteTitle && row.folderId && row.folderName
      ? { kind: "note", noteId: row.noteId, noteTitle: row.noteTitle, folderId: row.folderId,
        folderName: row.folderName, section: row.section, moved: row.moved }
      : row.quickCallId && row.quickCallStatus === "open" ? { kind: "waiting", quickCallId: row.quickCallId }
        : { kind: "dismissed" },
  }));
  const earlierNotes = items.length ? [] : (await query<Receipt["earlierNotes"][number]>(
    `SELECT n.id AS "noteId", n.title AS "noteTitle", f.name AS "folderName"
     FROM note_sources s JOIN notes n ON n.id = s.note_id AND n.owner_id = $2
     JOIN folders f ON f.id = n.folder_id AND f.owner_id = $2
     WHERE s.capture_id = $1 ORDER BY f.name, n.title`, [captureId, owner])).rows;
  return { capture, items, earlierNotes };
}

export type MoveTarget = { noteId: string } | { folderId: string };
export type MoveResult =
  | { ok: true; noteId: string; removedFromOriginal: boolean }
  | { ok: false; reason: "gone" | "not_filed" | "same_note" | "target_gone" };

// Move one filed item to another note, or to a new note in a folder. One transaction: the block is
// written to the new place first and only then taken, byte-exact, out of the old one. If the old
// note no longer holds it exactly once, the old note is left as it is; nothing is ever lost.
export async function moveCaptureItem(itemId: string, target: MoveTarget): Promise<MoveResult> {
  const owner = ownerId();
  return withTransaction(async () => {
    const item = (await query<{ captureId: string; noteId: string | null; written: string | null; text: string }>(
      `SELECT capture_id AS "captureId", note_id AS "noteId", written, item_text AS text
       FROM capture_items WHERE id = $1 AND owner_id = $2 FOR UPDATE`, [itemId, owner])).rows[0];
    if (!item) return { ok: false, reason: "gone" };
    if (!item.noteId || item.written === null) return { ok: false, reason: "not_filed" };
    if ("noteId" in target && target.noteId === item.noteId) return { ok: false, reason: "same_note" };

    // Lock both notes in id order so two moves cannot deadlock.
    const lockIds = [item.noteId, ...("noteId" in target ? [target.noteId] : [])].sort();
    const locked = (await query<{ id: string; body: string }>(`SELECT id, body FROM notes
      WHERE id = ANY($1::uuid[]) AND owner_id = $2 ORDER BY id FOR UPDATE`, [lockIds, owner])).rows;
    const source = locked.find((note) => note.id === item.noteId);

    let destination: string;
    if ("noteId" in target) {
      if (!locked.some((note) => note.id === target.noteId)) return { ok: false, reason: "target_gone" };
      await appendToNote(target.noteId, item.written);
      destination = target.noteId;
    } else {
      const folder = (await query<{ id: string }>(
        "SELECT id FROM folders WHERE id = $1 AND owner_id = $2 FOR KEY SHARE", [target.folderId, owner])).rows[0];
      if (!folder) return { ok: false, reason: "target_gone" };
      destination = (await createNote({ folderId: folder.id, title: titleFromItem(item.text), body: item.written })).id;
    }
    await linkNoteToCapture(destination, item.captureId);

    const removal = source ? removeBlockOnce(source.body, item.written) : null;
    if (removal) {
      await query(`UPDATE notes SET body = $2, updated_at = clock_timestamp() WHERE id = $1 AND owner_id = $3`,
        [item.noteId, removal.newBody, owner]);
    }
    await query(`UPDATE capture_items SET note_id = $2, section = '', moved_from_note_id = $3, moved_at = now()
      WHERE id = $1 AND owner_id = $4`, [itemId, destination, item.noteId, owner]);
    return { ok: true, noteId: destination, removedFromOriginal: !!removal };
  });
}
