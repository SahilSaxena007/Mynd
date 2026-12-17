import { loadEnvConfig } from "@next/env";
import { withOwner } from "./owner";
import { getLegacyOwner } from "./users";

// Terminal scripts act on the vault they always acted on: the legacy owner's. Opens the owner scope
// for the whole script so every query in it is scoped like a request.
export async function runAsLegacyOwner(main: () => Promise<void>): Promise<void> {
  loadEnvConfig(process.cwd());
  let owner: string;
  try {
    owner = (await getLegacyOwner()).id;
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? ` (${String(error.code)})` : "";
    console.error(`FAIL: could not find the vault's owner${code}. Run npm run db:migrate first.`);
    process.exitCode = 1;
    const { closeDb } = await import("./client");
    await closeDb();
    return;
  }
  await withOwner(owner, main);
}
