import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

// S8-1, enforced statically: every SQL statement in lib/db/ that reads or writes a user-owned table
// must mention owner_id. Types cannot catch a missing filter; this does. Free, no database.
const OWNED = ["captures", "folders", "notes", "rules", "quick_calls", "organize_runs", "asks", "model_calls", "capture_items", "meetings", "oauth_requests", "calendar_connections", "calendar_proposals"];
// Files that are not the app's query layer: test fakes and isolated-schema helpers, the migration.
const SKIP = new Set(["ask-check-support.ts", "quick-calls-check-support.ts", "organize-check-support.ts",
  "smoke-support.ts", "beta-check-support.ts", "schema.sql", "migrate.ts"]);
// Statements that are deliberately unscoped, each with the reason. Matched on their exact opening.
const ALLOWED = [
  // countModelCallsToday: the service-wide DAILY_CALL_CAP. Returns a count only, never a row.
  "SELECT count(*) AS count FROM model_calls WHERE created_at >=",
];

const tableRef = new RegExp(`\\b(?:FROM|JOIN|UPDATE|INTO)\\s+(${OWNED.join("|")})\\b`, "i");

async function main() {
  const dir = join(process.cwd(), "lib/db");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".ts") && !SKIP.has(name));
  const failures: string[] = [];
  let checked = 0;
  for (const file of files) {
    const source = await readFile(join(dir, file), "utf8");
    for (const match of source.matchAll(/`([^`]*)`|"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g)) {
      const sql = (match[1] ?? match[2] ?? match[3] ?? "").replace(/\s+/g, " ").trim();
      if (!/\b(SELECT|INSERT|UPDATE)\b/.test(sql) || !tableRef.test(sql)) continue;
      checked += 1;
      if (sql.includes("owner_id") || ALLOWED.some((prefix) => sql.startsWith(prefix))) continue;
      failures.push(`${file}: ${sql.slice(0, 120)}`);
    }
  }
  assert.ok(checked >= 40, `Expected to find the query layer's statements, found ${checked}.`);
  if (failures.length) {
    console.error(`Unscoped statements on user-owned tables:\n${failures.join("\n")}`);
    process.exitCode = 1;
    return;
  }
  // The scanner itself must catch an unscoped statement.
  assert.ok(tableRef.test("SELECT id FROM notes WHERE id = $1") && !"SELECT id FROM notes WHERE id = $1".includes("owner_id"));
  console.log(`PASS: ${checked} statements on user-owned tables in lib/db/ are all owner-scoped (${ALLOWED.length} documented exceptions).`);
}

void main();
