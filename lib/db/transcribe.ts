import { hasOwner, ownerId } from "./owner";
import { query, withTransaction } from "./transaction";

// The table is also in schema.sql. It is created here on first use as well, so the transcription
// spend guard works on a database that has not had `db:migrate` run since B2 (staging, today).
const ddl = `
CREATE TABLE IF NOT EXISTS transcribe_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  model text NOT NULL,
  audio_seconds numeric(10,2) NOT NULL,
  est_cost_usd numeric(10,6) NOT NULL DEFAULT 0,
  finished boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transcribe_calls_created_at_idx ON transcribe_calls (created_at);
ALTER TABLE transcribe_calls ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users(id);`;

let ready: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  ready ??= query("SELECT owner_id FROM transcribe_calls LIMIT 0")
    .then(() => undefined, () => query(ddl).then(() => undefined));
  ready.catch(() => { ready = null; });
  return ready;
}

const todayStart = `(date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`;

export type TranscribeReservation =
  | { ok: true; id: string; usedTodaySeconds: number }
  | { ok: false; usedTodaySeconds: number };

// Check-and-reserve under one lock, so two captures at once cannot both squeeze under the cap.
export async function reserveTranscribeSeconds(input: {
  kind: "file" | "live"; model: string; seconds: number; estCostUsd: number; dailyCapSeconds: number;
}): Promise<TranscribeReservation> {
  await ensureTable();
  return withTransaction(async () => {
    await query("SELECT pg_advisory_xact_lock(715003)");
    const { rows } = await query<{ total: string }>(`SELECT COALESCE(sum(audio_seconds), 0) AS total
      FROM transcribe_calls WHERE created_at >= ${todayStart}
      AND created_at < ${todayStart} + interval '24 hours'`);
    const used = Number(rows[0].total);
    if (!Number.isFinite(used) || used + input.seconds > input.dailyCapSeconds) {
      return { ok: false, usedTodaySeconds: used };
    }
    // Who it was for, for the record; the cap itself is for the whole deployment (the bill is one).
    const inserted = await query<{ id: string }>(`INSERT INTO transcribe_calls
      (kind, model, audio_seconds, est_cost_usd, owner_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.kind, input.model, input.seconds, input.estCostUsd, hasOwner() ? ownerId() : null]);
    return { ok: true, id: inserted.rows[0].id, usedTodaySeconds: used };
  });
}

// Lowers a reservation to what was really used. Never raises it: the reservation was the ceiling.
export async function settleTranscribeCall(id: string, seconds: number, estCostUsd: number): Promise<void> {
  await query(`UPDATE transcribe_calls SET audio_seconds = LEAST(audio_seconds, $2),
    est_cost_usd = LEAST(est_cost_usd, $3), finished = true WHERE id = $1`, [id, seconds, estCostUsd]);
}

export async function sumTranscribeSecondsToday(): Promise<number> {
  await ensureTable();
  const { rows } = await query<{ total: string }>(`SELECT COALESCE(sum(audio_seconds), 0) AS total
    FROM transcribe_calls WHERE created_at >= ${todayStart}
    AND created_at < ${todayStart} + interval '24 hours'`);
  return Number(rows[0].total);
}
