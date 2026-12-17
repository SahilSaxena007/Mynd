import { loadEnvConfig } from "@next/env";
import { isStaging } from "../lib/app-env";
import { closeDb } from "../lib/db/client";
import { migrate } from "../lib/db/migrate";

// P14: staging migrates itself on every start, so no schema change needs a laptop. Anywhere else this
// does nothing: production migrations stay a deliberate step (E3). A failure exits non-zero, so the
// new deployment never starts and Railway keeps the previous one serving.
async function main() {
  loadEnvConfig(process.cwd());
  if (!isStaging()) {
    console.log("migrate-on-start: not staging, skipped.");
    return;
  }
  try {
    console.log(`migrate-on-start: schema ${await migrate()}.`);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "setup error";
    console.error(`migrate-on-start: FAILED (${code}).`);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
