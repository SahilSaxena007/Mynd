import { query, withTransaction } from "./transaction";
import { ownerId } from "./owner";
import type { Capture } from "./types";

// B8: a shared link is saved once. The same video shared again within ten minutes (a double tap in
// the Share menu, a reload of the share screen) returns the first capture. A lock per owner and link
// makes two shares at the same moment wait for each other instead of both saving.
export async function saveSharedLink(url: string, body: string, device: string | undefined): Promise<{ id: string; repeated: boolean }> {
  const owner = ownerId();
  return withTransaction(async () => {
    await query("SELECT pg_advisory_xact_lock(hashtextextended($1, 8))", [`${owner} ${url}`]);
    const earlier = (await query<Pick<Capture, "id">>(`SELECT id FROM captures
      WHERE owner_id = $1 AND kind = 'link' AND position($2 in body) > 0 AND created_at > now() - interval '10 minutes'
      ORDER BY created_at DESC LIMIT 1`, [owner, url])).rows[0];
    if (earlier) return { id: earlier.id, repeated: true };
    const inserted = (await query<Pick<Capture, "id">>(`INSERT INTO captures (body, kind, captured_at, device, owner_id)
      VALUES ($1, 'link', now(), $2, $3) RETURNING id`, [body, device ?? null, owner])).rows[0];
    return { id: inserted.id, repeated: false };
  });
}
