import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import { withDatabase } from "../lib/db/client";
import { normaliseEmail } from "../lib/waitlist/email";
import { clientKey, createRateLimiter } from "../lib/waitlist/rate-limit";

// B9: the waitlist is the app's only unauthenticated write. Offline, no real database: a fake pool
// stands in for Postgres and enforces the same unique, lower-case rule as schema.sql.
async function main() {
  let passed = 0;
  const pass = (label: string) => console.log(`${++passed}. PASS: ${label}`);

  const rows: { email: string; source: string | null }[] = [];
  let failWrites = false;
  const statements: string[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      const text = sql.replace(/\s+/g, " ").trim();
      statements.push(text);
      assert.equal(text, "INSERT INTO waitlist (email, source) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING");
      if (failWrites) throw new Error(`duplicate key value violates constraint: Key (email)=(${String(values[0])})`);
      const [email, source] = values as [string, string | null];
      assert.equal(email, email.trim().toLowerCase(), "only normalised addresses reach the database");
      if (!rows.some((row) => row.email === email)) rows.push({ email, source });
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;

  // A fresh module instance per scenario would need cache tricks; instead each case uses its own
  // client address, and the rate-limit case is checked against the real route on a fresh address.
  const { POST } = await import("../app/api/waitlist/route");
  let ip = 0;
  const post = (body: unknown, opts: { ip?: string; type?: string; raw?: string } = {}) => POST(new Request("http://offline/api/waitlist", {
    method: "POST",
    headers: { "Content-Type": opts.type ?? "application/json", "x-real-ip": opts.ip ?? `10.0.0.${++ip}` },
    body: opts.raw ?? JSON.stringify(body),
  }));
  const read = async (response: Response) => ({ status: response.status, text: await response.text() });

  await withDatabase(pool, async () => {
    // 1. A valid address is stored once, normalised, and the reply carries nothing but ok.
    const first = await read(await post({ email: "  Maya.Creator@Example.COM ", source: "Outreach" }));
    assert.equal(first.status, 200);
    assert.equal(first.text, JSON.stringify({ ok: true }));
    assert.deepEqual(rows, [{ email: "maya.creator@example.com", source: "outreach" }]);
    pass("valid email stored lower-cased and trimmed; reply is exactly {\"ok\":true}");

    // 2. The same address again, in another case: idempotent, and the reply is identical.
    const again = await read(await post({ email: "MAYA.creator@example.com" }));
    assert.equal(again.status, 200);
    assert.equal(again.text, first.text);
    assert.equal(rows.length, 1);
    pass("repeat sign-up is a no-op with the same reply, so it reveals nothing");

    // 3. Invalid input is refused with 400 and nothing written.
    const before = statements.length;
    const bad: unknown[] = [
      {}, { email: "" }, { email: "   " }, { email: "no-at-sign" }, { email: "a@b" }, { email: "a@b.c" },
      { email: "two@@example.com" }, { email: "a b@example.com" }, { email: ".dot@example.com" },
      { email: "dot..dot@example.com" }, { email: "x@-bad.com" }, { email: "<script>@example.com" },
      { email: "line\nbreak@example.com" }, { email: `${"a".repeat(65)}@example.com` },
      { email: `a@${"b".repeat(250)}.com` }, { email: 42 }, { email: ["a@example.com"] }, { email: null },
      [], "a@example.com", null,
    ];
    for (const body of bad) {
      const response = await read(await post(body));
      assert.equal(response.status, 400, `expected 400 for ${JSON.stringify(body)}`);
      assert.ok(!response.text.includes("@"), "an error never echoes the address");
    }
    assert.equal((await post(undefined, { raw: "{not json" })).status, 400);
    assert.equal(statements.length, before);
    pass(`${bad.length + 1} malformed inputs refused with 400, none reach the database, none echoed`);

    // 4. Wrong content type and oversized bodies are refused before parsing.
    assert.equal((await post(undefined, { type: "text/plain", raw: "a@example.com" })).status, 415);
    assert.equal((await post(undefined, { raw: JSON.stringify({ email: "a@example.com", pad: "x".repeat(2000) }) })).status, 413);
    assert.equal(statements.length, before);
    pass("non-JSON (415) and bodies over 1 KB (413) are refused without a write");

    // 5. The bot trap answers like success and stores nothing.
    const trapped = await read(await post({ email: "bot@example.com", company: "Acme" }));
    assert.equal(trapped.status, 200);
    assert.equal(trapped.text, first.text);
    assert.equal(rows.length, 1);
    pass("filled hidden field: same {\"ok\":true}, nothing stored");

    // 6. A database failure is a generic 500 that never repeats the address or the driver's message.
    failWrites = true;
    const errors: unknown[] = [];
    const originalError = console.error;
    console.error = (...args: unknown[]) => { errors.push(...args); };
    try {
      const failed = await read(await post({ email: "secret.person@example.com" }));
      assert.equal(failed.status, 500);
      assert.ok(!failed.text.includes("secret.person"));
      assert.ok(!errors.some((entry) => String(entry).includes("secret.person")), "the log never holds the address");
    } finally {
      console.error = originalError;
      failWrites = false;
    }
    pass("write failure: 500 with a fixed message; neither reply nor log contains the address");

    // 7. Rate limit on the real route: the sixth try from one address inside ten minutes is 429,
    //    and counted tries include bad ones, so probing costs the same as signing up.
    const one = "203.0.113.7";
    const results: number[] = [];
    for (let i = 0; i < 6; i++) results.push((await post({ email: i % 2 ? "bad" : `p${i}@example.com` }, { ip: one })).status);
    assert.deepEqual(results, [200, 400, 200, 400, 200, 429]);
    const limited = await read(await post({ email: "late@example.com" }, { ip: one }));
    assert.equal(limited.status, 429);
    assert.ok(!rows.some((row) => row.email === "late@example.com"));
    pass("per-address limit: 5 tries per 10 minutes, then 429 with nothing stored");
  });

  // 8. The limiter itself: windows reset, the global ceiling holds across addresses, memory is bounded.
  let now = 0;
  const limiter = createRateLimiter({ perClient: 2, global: 3, windowMs: 1000 }, () => now);
  assert.deepEqual(["a", "a", "a"].map((key) => limiter.allow(key)), [true, true, false]);
  assert.equal(limiter.allow("b"), true);
  assert.equal(limiter.allow("c"), false, "global ceiling reached across different addresses");
  now = 1000;
  assert.equal(limiter.allow("a"), true, "a new window starts after windowMs");
  const flood = createRateLimiter({ perClient: 1, global: 1_000_000, windowMs: 60_000 }, () => 0);
  for (let i = 0; i <= 10_000; i++) flood.allow(`k${i}`);
  assert.equal(flood.allow("fresh"), false, "a flood of distinct addresses fails closed");
  pass("limiter: window reset, global ceiling, and fail-closed under an address flood");

  // 9. Client address: X-Real-IP first, else the last X-Forwarded-For entry (the one the edge adds).
  const key = (headers: Record<string, string>) => clientKey(new Request("http://offline", { headers }));
  assert.equal(key({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }), "1.1.1.1");
  assert.equal(key({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" }), "2.2.2.2");
  assert.equal(key({}), "unknown");
  assert.equal(normaliseEmail("Ünïcode@example.com"), null);
  pass("client address cannot be chosen by prepending to X-Forwarded-For");

  // 10. Vault screens keep their gate: the vault API still refuses a request with no token.
  process.env.SECRET_TOKEN = "offline-waitlist-check";
  const { GET: vault } = await import("../app/api/vault/route");
  assert.equal((await vault(new Request("http://offline/api/vault"))).status, 401);
  assert.equal((await vault(new Request("http://offline/api/vault", { headers: { SECRET_TOKEN: "wrong" } }))).status, 401);
  pass("the vault API still answers 401 without the token");

  // 11. SEC3: the landing page and everything in its folder are static marketing; none of it may
  //     reach the vault, the database, the token or the auth layer. The route exports POST only.
  const dir = join(process.cwd(), "app/join");
  const files = (await readdir(dir)).filter((name) => /\.(tsx?|css)$/.test(name));
  assert.ok(files.includes("page.tsx"));
  for (const name of files) {
    const source = await readFile(join(dir, name), "utf8");
    for (const forbidden of [/lib\/db/, /lib\/auth/, /vault-data/, /TokenGate/, /components\/token/, /\/api\/(?!waitlist)/, /SECRET_TOKEN/, /process\.env/]) {
      assert.ok(!forbidden.test(source), `${name} must not reference ${forbidden}`);
    }
    for (const script of [/googletagmanager|google-analytics|gtag\(|plausible|segment|posthog|hotjar|mixpanel|fbq\(/i]) {
      assert.ok(!script.test(source), `${name} must not load a tracking script`);
    }
  }
  const route = await readFile(join(process.cwd(), "app/api/waitlist/route.ts"), "utf8");
  assert.deepEqual([...route.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]), ["POST"]);
  assert.ok(!/SELECT|RETURNING/i.test(await readFile(join(process.cwd(), "lib/db/waitlist.ts"), "utf8")), "the waitlist query reads nothing back");
  pass("/join imports no vault, database, token or tracking code; the endpoint is POST-only and write-only");

  console.log(`\nAll ${passed} waitlist checks passed.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
