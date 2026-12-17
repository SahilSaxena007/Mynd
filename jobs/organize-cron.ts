import { loadEnvConfig } from "@next/env";
import { closeDb } from "../lib/db/client";
import { runOrganize } from "../lib/organizer";
import { withOwner } from "../lib/db/owner";
import { listOrganizeOwners } from "../lib/db/users";

async function main() {
  loadEnvConfig(process.cwd());
  try {
    // S8-1: one run per user, each in its own scope and transaction. One user's failure is logged
    // and the loop goes on, so it can never roll back or block another user's vault.
    const owners = await listOrganizeOwners();
    for (const owner of owners) {
      try {
        await withOwner(owner, () => runOrganize({ trigger: "cron" }));
      } catch (error) {
        // runOrganize exposes only its sanitized operational error, never a raw cause.
        console.error(`Organize failed for one user: ${error instanceof Error ? error.message : "Organize failed."}`);
        process.exitCode = 1;
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Organize failed.");
    process.exitCode = 1;
  } finally {
    try { await closeDb(); } catch {
      console.error("Database close failed.");
      process.exitCode = 1;
    }
  }
}
void main();
