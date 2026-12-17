import { query } from "./transaction";

// The only write the public internet can reach. Idempotent: a repeat address changes nothing.
// Returns nothing on purpose, so no caller can tell a new address from a stored one.
export async function addToWaitlist(email: string, source: string | null): Promise<void> {
  await query(
    `INSERT INTO waitlist (email, source) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING`,
    [email, source],
  );
}
