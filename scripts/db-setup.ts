import { loadEnvConfig } from "@next/env";
import { closeDb } from "../lib/db/client";
import { migrate } from "../lib/db/migrate";
import { seed } from "../lib/db/seed";
import { describeDatabaseTarget } from "../lib/app-env";
import { withOwner } from "../lib/db/owner";
import { getLegacyOwner } from "../lib/db/users";

async function main() {
  loadEnvConfig(process.cwd());
  try {
    const action = process.argv[2];
    // Say which database before touching it: staging and production differ only by DATABASE_URL.
    console.log(`Target database: ${describeDatabaseTarget(process.env.DATABASE_URL)}`);
    if (action === "migrate") console.log(`PASS: Schema ${await migrate()}.`);
    else if (action === "seed") {
      // The seed fills the legacy owner's vault; new accounts get their starter folders at sign-up.
      const folders = await withOwner((await getLegacyOwner()).id, () => seed());
      console.log(`PASS: Seed folders present: ${folders.map((folder) => folder.name).join(", ")}.`);
    } else throw new Error("Expected migrate or seed.");
  } catch (error) {
    // Avoid logging provider errors, which can include credentials or row contents.
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "setup error";
    console.error(`FAIL: Database setup (${code}).`);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

void main();
