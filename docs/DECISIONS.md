# DECISIONS.md — Mynd / vault decision log

Append-only. Every decision (new or changed) gets a dated entry with a one-line rationale.
A future planning session reads `AGENTS.md`, `ARCHITECTURE.md`, `docs/`, and this file —
and is current. The context lives on disk, never in chat history.

Format: `### YYYY-MM-DD — <ID> <decision>` followed by a `**Why:**` line.
A superseded decision is never deleted — a later entry says what replaced it and why.

---

# 2026-09-15 — Backlog entry: decisions made before this log existed

These were settled in earlier sessions and are recorded here on the day the log was
created. The dates below are the log date, not the original decision date.

## Naming

### 2026-09-15 — N1 "Mynd" is the product/brand name; "vault" is the internal system name
Used in the repo, the database, and the code. Keep the two separate.
**Why:** the internal noun stays stable while the brand is free to change; the split is
deliberate, not drift.

## Stack

### 2026-09-15 — S1 Next.js + TypeScript (App Router); ONE web app, installable as a PWA on phone and laptop
**Why:** one surface and one deploy for both devices; no native app to maintain.

### 2026-09-15 — S2 Database access is plain `pg` + raw SQL — no ORM
**Why:** readability and familiarity beat generated types here; we always see exactly what
runs. (`docs/slice-1-spec.md` recommended Drizzle as Option A; the human chose Option B —
this entry overrides that recommendation.)

### 2026-09-15 — S3 Postgres on Railway; public networking during local dev, switch to internal on deploy
**Why:** one database, one host, no local Postgres to babysit; internal networking later
removes the public surface.

### 2026-09-15 — S4 Every model call goes through `lib/model/` — never a provider SDK directly
**Why:** routing cheap/strong models and swapping providers must be a config change, not a
rewrite.

### 2026-09-15 — S5 v1 uses ONE model, but Stage 1 (split) and Stage 2 (route/write) are two SEPARATE prompts with isolated context
**Why:** isolated context stops split-stage reasoning from leaking into routing, and makes
splitting to two different models later a one-line change.

### 2026-09-15 — S6 Model defaults: organise = Haiku, answer = Sonnet; both swappable by env
**Why:** the high-volume step gets the cheap model; the quality-critical answer gets the
strong one.

### 2026-09-15 — S7 Single user, one shared secret token, for now
**Why:** accounts are deferred; a token in a header is enough for one person and costs
nothing to build.

## Cost (target: 80–90% margin)

### 2026-09-15 — C1 Route the high-volume split step to the cheapest capable model
**Why:** split is the per-capture volume driver — the cheapest place to save the most.

### 2026-09-15 — C2 Prompt-cache the repeated organise context (folder catalog, note summaries, system prompt)
**Why:** that block is near-identical every run, so caching takes ~90% off its input cost.

### 2026-09-15 — C3 Run the background organise job on the Batch API
**Why:** it is asynchronous by nature, so the batch discount is free.

### 2026-09-15 — C4 Defer embeddings; load relevant notes directly while the vault is in the low hundreds of notes
**Why:** at this size direct loading is cheaper and simpler than an embedding index;
revisit when the vault grows.

## Data model — 5 tables

### 2026-09-15 — DM1 `captures` — raw and immutable; `status` IS the pipeline (pending|processed|failed); `kind` reserved for future media
**Why:** the source of truth must never be edited, so any organising mistake stays
recoverable from the original dump.

### 2026-09-15 — DM2 `folders` — `description` carries BOTH the folder's purpose AND its grouping rule (e.g. journal = one note per calendar day); plus `color` and `parent_id`
**Why:** the organiser reads folder behaviour as prose, so a folder's rule is changed by
editing text, never by changing pipeline code.

### 2026-09-15 — DM3 `notes` — `title`, `summary` (drives append-vs-create), `body` in Markdown; `embedding` column reserved
**Why:** the one-line summary lets Stage 2 decide append-vs-create without loading every
full body.

### 2026-09-15 — DM4 `note_sources` — many-to-many notes↔captures provenance
**Why:** one topic can grow across many days' captures, and this table is what the
code-side coverage check reads to prove nothing was dropped.

### 2026-09-15 — DM5 `rules` — the user's corrections in their own words, read at the start of every organise run
**Why:** the learning loop is stored as the user's own language, not as compiled logic.

## The organiser pipeline

### 2026-09-15 — P1 Four stages, alternating code/AI
Stage 0 gather [code] → Stage 1 split [AI prompt #1] → pool all items → Stage 2 route &
write [AI prompt #2, emits a confidence per item] → Stage 3 verify & apply [code: coverage
check, confidence gate, single transaction].
**Why:** every AI judgment is bracketed by code that checks it; Stage 2 emits a PLAN, and
only code writes.

### 2026-09-15 — P2 Pool all items from the whole run before routing
**Why:** items from different captures can belong to one topic-thread; pooling is what lets
them meet.

## The four organiser decisions

### 2026-09-15 — D1 Safe-append in v1 — never rewrite a whole note; a "tidy/regenerate" pass is v2
**Why:** appending cannot destroy existing content, so the worst failure is an untidy note
rather than a lost one. (Already true in code: `appendToNote` concatenates in one SQL
statement.)

### 2026-09-15 — D2 High-confidence (~90%) auto-files silently; low-confidence (~10%) goes to a Quick Calls queue with 2–3 options
The user's pick files the item AND becomes a rule. The queue must never lose an item and
must never block the 90%.
**Why:** the user's attention is the scarce resource — spend it only where the model is
genuinely unsure, and convert each spend into a permanent rule.

### 2026-09-15 — D3 "Never add information" is enforced by instruction in v1 (the softer guarantee), PLUS a separate offline grader model that scores added/dropped info — measurement only, never in the write path
**Why:** we cannot yet verify semantic faithfulness in code, so we instruct for it and
measure it independently; a grader in the write path would make a model responsible for a
guarantee.

### 2026-09-15 — D4 One model for v1, two separate prompts, isolated context, behind the swappable layer
**Why:** fewer moving parts now, and splitting into two models later is a config change.

## The five non-negotiable rules (the product IS these)

### 2026-09-15 — R1 No silent loss — enforced by a CODE coverage check, never by trusting the model

### 2026-09-15 — R2 The vault is never half-written — all writes for one run in ONE transaction

### 2026-09-15 — R3 Never add information — the organiser may rephrase, never augment

### 2026-09-15 — R4 One topic per note

### 2026-09-15 — R5 Ask never fabricates — answer only from the notes, else "not in your notes"; cite sources

**Why (all five):** these are the reasons to trust the product with your own thinking. If
any one of them fails, the vault stops being worth using.

## Core principle

### 2026-09-15 — CP1 THE LLM MAKES DECISIONS; CODE MAKES GUARANTEES
**Why:** judgment lives in `lib/prompts/`, where organisation quality is tuned; guarantees
(coverage check, transaction) live in code files. A model is never responsible for a
guarantee.

### 2026-09-15 — CP2 Human-in-the-loop is "correction, not construction"
**Why:** the user never does cold filing; they nudge, and each correction becomes a rule
that feeds the next run — ownership through correction.

## Organising philosophy (information architecture)

### 2026-09-15 — IA1 Wurman/LATCH for structure — category now; time and alphabet views later

### 2026-09-15 — IA2 GTD/Allen for the capture-then-organise pipeline

### 2026-09-15 — IA3 Zettelkasten/Luhmann for one-idea-per-note — note links are a v2 Wiki stage

### 2026-09-15 — IA4 Forte/PARA for the discipline not to over-engineer the taxonomy

**Why (all four):** the filing behaviour is grounded in established IA practice rather than
invented per-feature, which keeps the taxonomy small and the rules explainable.

## Spend protection

### 2026-09-15 — SP1 Mandatory before ANY model call ships: provider monthly cap ($20) + billing alerts, PLUS code-level guards in `lib/model` (max tokens/call, max calls/run, daily cap — all from env)
**Why:** the provider cap is the last line of defence, not the first; a runaway loop must be
stopped by our own code before it ever reaches the provider. The env vars are already
reserved in `.env.example`; enforcement lands with `lib/model/` in slice 3.

## Deferred — do NOT build in v1

### 2026-09-15 — X1 Not in v1
Native float-anywhere capture widget · accounts/multi-user · offline capture ·
embeddings/semantic search · image/link/video capture · note-to-note links (Wiki stage) ·
multi-lens views · UI polish.
**Why:** each one is a whole project; shipping the three paths end-to-end first is what
proves the idea. If a task seems to require one of these, STOP and ask the human.

## Build order

### 2026-09-15 — B1 Seven slices; each runs and is verified before the next
1. Schema + db layer — **DONE**
2. Capture endpoint + mic capture screen (Path 1) — **NEXT**
3. Model layer + organiser + cron (Path 2)
4. Vault home + note view (the magic moment)
5. Ask endpoint + ask logic (Path 3)
6. Quick Calls + rules (the learning loop)
7. Grader (measurement)

**Why:** no big-bang build; every slice is independently runnable and testable.

### 2026-09-15 — B2 Slice 1 is complete and verified
**Why:** the five tables exist on Railway Postgres, `lib/db/` holds every query (no SQL
elsewhere), `withTransaction` is in place for R2, `appendToNote` is an atomic concat (D1),
Journal and Inbox are seeded, and `npm run smoke` passes all seven acceptance steps.

## Process

### 2026-09-15 — PR1 Every decision, new or changed, is appended to this file — dated, with a one-line rationale — at the end of each planning session, along with the relevant slice spec
**Why:** the context must live on disk; chat history does not survive a session.

---

# 2026-09-15 — Slice 2 planning (capture, Path 1)

Spec: `docs/slice-2-spec.md`.

## Capture (Path 1)

### 2026-09-15 — CAP1 No speech code in Mynd — the capture screen is an autofocused textarea and Wispr (or the iOS keyboard mic key) types into it
**Why:** dictation is already solved at the OS level on both devices, so writing a Web
Speech path would add a stateful recording UI, permission prompts, and an iOS Safari
fallback to maintain — for a feature the user would rarely reach. No audio ever touches
our server. (Considered and rejected: an in-app mic button, and a mic-with-fallback.)

### 2026-09-15 — CAP2 Send is not optimistic — the textarea clears only after a 2xx; on any failure the text stays put, with the error shown and Send still live
**Why:** an optimistic clear means a dropped connection silently eats a thought, which is
the spirit of R1 even though R1 formally governs the organiser. A real retry buffer would
be offline capture, deferred by X1.

### 2026-09-15 — CAP3 The captures log screen ships in slice 2, not later
**Why:** without it, nothing in the app confirms a thought was saved, and the slice could
only be verified at a terminal; with it, slice 2 is verifiable on the phone and slice 3
gets a free progress view as captures flip pending→processed. Costs one query, one GET
endpoint, one read-only screen — all already planned in `vault-codebase-skeleton.md`.

### 2026-09-15 — CAP4 Nothing in Mynd ever deletes a capture — no delete endpoint, no UI action, and no DELETE statement anywhere in the codebase, including test scripts
**Why:** DM1 makes the raw dump the recoverable source of truth, and the cheapest way to
guarantee that is for the capability not to exist at all — a delete path written "just for
tests" is still a delete path. Rows created by `scripts/smoke-capture.ts` stay in the inbox
as real pending captures and get organised by slice 3 like any other dump.
(Supersedes the same-day draft of CAP4, which allowed the smoke script to remove rows it
had inserted itself; the human ruled that out as an unnecessary risk.)

## Stack (continued)

### 2026-09-15 — S8 Auth for the browser: the token is typed once into an unlock screen, kept in `localStorage`, and sent as the `SECRET_TOKEN` header on every request
**Why:** it needs no cookie handling, no login route, and no session, and the existing
`lib/auth.ts::requireToken` stub already works as written. (Considered and rejected: an
httpOnly cookie via a login route — safer against XSS but a second auth path to build; and
a bookmarked `?t=…` URL — fastest phone setup but the token lands in history and logs.)

### 2026-09-15 — S9 Add a `withAuth(handler)` wrapper in `lib/auth.ts`; do not rewrite `requireToken`
**Why:** `requireToken` signals failure by throwing a `Response`, which every one of the
seven eventual endpoints would otherwise catch by hand; one wrapper gives them all a single
auth path and keeps misconfiguration from leaking a 500 body.

## Data model (continued)

### 2026-09-15 — DM6 The server sets `captured_at`; a client-supplied value is ignored, as is a client-supplied `kind`
**Why:** with offline capture deferred, the phone clock buys nothing and a skewed device
clock would silently file a thought under the wrong journal day, poisoning DM2's grouping
rule. `captured_at` and `created_at` are identical in v1 by design and diverge only when
offline capture makes "when you spoke it" different from "when it synced".

## Build order (continued)

### 2026-09-15 — B3 No PWA manifest until slice 4
**Why:** slice 2 works in a browser tab, and the manifest is worth writing when there is a
real shell worth installing to a home screen.

### 2026-09-16 — S10 Vault at `/` is the home screen; Capture lives at `/capture`
**Why:** Vault as home is the locked design. The slice-2 wording calling Capture the
default landing place was an error, corrected in the spec. Do not redirect `/` to
`/capture` or move Vault. The product's mic navigation opens Capture; slice 2 supplies
the specified Capture tab without adding speech recording or audio handling.

---

# 2026-09-17 — Slice 2 manual testing: two defects fixed

Slice 2 was built by Codex, then manually tested. `typecheck`, `lint`, and the 8-check
`npm run smoke:capture` all passed; two manual scenarios failed. Both fixes are UI-only —
no endpoint, schema, or SQL change.

## Capture (Path 1, continued)

### 2026-09-17 — CAP5 The capture draft lives in `localStorage`, not React state, and is cleared only after a confirmed 2xx
**Why:** CAP2's send logic was already correct (a failed send never cleared the box), but the
draft existed only in React state, so *any* page reload destroyed it — a dev-server restart,
a pull-to-refresh, a browser crash, or iOS Safari discarding a backgrounded tab, which is
routine on the phone this is built for. CAP2's letter was satisfied and its intent — never
lose a thought — was not. One draft, no queue, no retry, no sync: this is a draft buffer, so
the deferred offline capture in X1 stays deferred. Implemented as an external store
(`components/draft.ts`) mirroring `components/token.ts`, with an in-memory fallback so a
private window with site storage blocked still types normally.

### 2026-09-17 — CAP6 Unlock verifies the token against an authenticated endpoint before storing it
**Why:** `TokenGate` tested only that a token *existed*, so any typed string opened the
capture screen and the mistake surfaced later as a 401 on first send — the user saw a working
app that silently could not save. Unlock now calls `GET /api/captures` with the candidate and
stores it only on a 200; a 401 says the token is wrong, and a network error or 5xx says the
server is unreachable, so a down server is never misreported as a bad token. Reuses the
existing endpoint rather than adding an eighth. This was a gap in `docs/slice-2-spec.md`
(which specified post-401 behaviour but never required validation at unlock), not a Codex
error.

## Process

### 2026-09-17 — PR2 A slice is not done when its automated test passes — it is done when the manual scenarios pass on the real device
**Why:** both CAP5 and CAP6 were invisible to a green 8/8 HTTP smoke test; they were only
found by a human typing into a box and pulling the plug. Every future slice gets a written
manual checklist alongside its script.

## Environment / config

### 2026-09-18 — E1 `next.config.ts` sets `allowedDevOrigins` so the app can be opened from the phone over the LAN
**Why:** Next 16 refuses to serve its dev/HMR client to a non-localhost origin unless that
origin is named. The failure is silent and very misleading: the LAN address returns HTTP 200,
the page renders, every `/_next/static/*` asset loads with identical bytes — but React never
hydrates, so the Unlock button stays disabled forever and the app looks broken. It presents
as a UI bug and is actually a dev-server origin check. (Diagnosed the long way on 2026-09-18
after wrongly suspecting `TokenGate` and the draft store; `curl` masked it because script
tags and curl send no `Origin` header, while the HMR websocket and RSC requests do.)
**Watch out:** the listed address is DHCP-assigned and changes when the laptop rejoins
Wi-Fi. When phone access breaks again, re-run `ipconfig` and update this list first — it is
almost never the application code. Dev-only; no effect on a production build.

### 2026-09-18 — E2 Phone testing during development uses the LAN IP with `npm run dev -- -H 0.0.0.0`, over plain HTTP
**Why:** the default binding accepts only connections from the laptop itself. Plain HTTP is
sufficient — `localStorage` works on insecure origins, so the token gate and draft buffer
behave normally; HTTPS matters only for PWA install, deferred to slice 4 by B3. A public
tunnel would also work but exposes the dev server and the real Railway database to the
internet behind nothing but the token, so LAN is the default.

## Build order (continued)

### 2026-09-18 — B4 Slice 2 is complete and verified
**Why:** `typecheck`, `lint`, and the 8-check `npm run smoke:capture` all pass; the manual
scenarios pass on both laptop and phone, including the two that found CAP5 and CAP6 and the
one that found E1. Capture works end to end: dictate on the phone with Wispr, send, and see
the dump in the inbox as `pending`. Path 1 is done. Next: slice 3 (model layer + spend guard
+ organiser + cron) — still to be scoped; see the three open questions parked on 2026-09-16.

---

# 2026-09-18 — Slice 3 planning (the organiser)

Specs: `docs/slice-3a-spec.md`. 3b and 3c to be specced when 3a is verified.

## Build order (continued)

### 2026-09-18 — B5 Slice 3 splits into 3a / 3b / 3c
**3a:** `lib/model/` + spend guard + Stage 0 gather + Stage 1 split, read-only — reads real
captures, prints the atomic items, writes nothing to the vault. **3b:** Stage 2 route + Stage 3
verify and apply + the coverage guarantee + the transaction + `quick_calls`. **3c:** the cron.
**Why:** it was the largest step in the build order and the first that can spend money, so a
prompt bug and a write bug could hide behind each other. 3a makes split quality judgable for
pennies before any code can touch the vault, and it is cheap to re-run as the capture corpus
grows. (Considered and rejected: keeping slice 3 whole; splitting only pipeline-then-cron.)

## Data model (continued) — now 7 tables

### 2026-09-18 — DM7 A `quick_calls` table is the destination for low-confidence items (created in 3b)
Holds the item text, its source capture, the 2–3 options Stage 2 proposed, and a status.
**Why:** D2 queues the unsure ~10% and R1's coverage check is "every item filed OR queued", but
none of the five tables could hold a queued item — so slice 3 could not satisfy R1 as written.
A real table makes coverage provable, and slice 6 then builds UI over a table that already holds
real data. (Considered and rejected: filing low-confidence items into the Inbox folder, which
discards Stage 2's proposed options and piles up review notes in a real folder; and leaving the
capture pending for retry, which breaks R1 in spirit because nothing changes between runs, so
the same item scores the same forever and silently never lands.)

### 2026-09-18 — DM8 A `model_calls` table logs one row per model call
Job, model id, input/output/cached tokens, estimated USD, timestamp.
**Why:** the SP1 daily cap needs a durable count — in-process memory does not survive a restart
and a file does not survive Railway's ephemeral filesystem — so the cap becomes a COUNT over
today's rows. The same table then gives real cost observability from the first call: cost per
run, per day, per capture, which is the only way to know whether the 80–90% margin holds rather
than assuming it. (Considered and rejected: a single counter row, which satisfies the cap with
less schema but leaves margin a guess; and deferring the daily cap to 3b, which would ship model
calls without the full SP1 guard in exactly the slice where a fresh prompt is most likely to
loop.)

## Spend protection (continued)

### 2026-09-18 — SP2 The spend guard lives inside `lib/model/complete()` and fails closed
A missing, empty, or non-numeric `MAX_TOKENS_PER_CALL` / `MAX_CALLS_PER_RUN` / `DAILY_CALL_CAP`
refuses the call. A request above the per-call ceiling is refused, never silently clamped. The
per-run counter lives in `AsyncLocalStorage` via `withModelRun`, mirroring
`lib/db/transaction.ts`, and `complete()` outside a run throws. On breach: log, throw, no retry.
**Why:** a guard a caller can forget to invoke is not a guard, and this is the file every model
call must pass through anyway (S4). Fail-closed matters because the failure it prevents costs
money, and a silent clamp would change behaviour invisibly.

## The organiser pipeline (continued)

### 2026-09-18 — P3 Stage 1 and Stage 2 use structured outputs (`output_config.format`), not a prompt requesting JSON
**Why:** the API then guarantees the response shape, so the parse cannot fail. This is CP1
exactly — the model decides content, code guarantees form — and it removes a whole class of
"the model returned prose instead of JSON" failure from the write path.

## Cost — revisions to earlier decisions

### 2026-09-18 — C5 Revises C2: prompt caching can only help *within* a single run, never across runs
**Why:** cache entries live 5 minutes by default and 1 hour at most, while the cron runs roughly
12 hours apart — so every run starts cold, always. The minimum cacheable prefix is also
512–4096 tokens depending on model, and the organise context starts far below that with two
folders and no notes, so an early `cache_control` breakpoint silently does nothing. C2 remains
worth doing for the per-capture Stage 1 calls inside one run, which do share a prefix. Claim a
saving only when `usage.cache_read_input_tokens` proves one.

### 2026-09-18 — C6 Revises C3: the organise job runs synchronous model calls, not the Batch API
**Why:** `vault-codebase-skeleton.md:98` called batch "a flag set in `jobs/organize-cron.ts`",
which understates it badly. Batch is asynchronous and the pipeline is strictly sequential —
Stage 2 cannot start until every Stage 1 result is pooled — so batching turns one cron
invocation into a three-invocation state machine with persisted state and its own failure modes
(an expired batch, a half-collected run). Measured prize at expected volume: a ten-capture run
on Haiku 4.5 is roughly 15K input / 5K output, about **$0.04**; twice daily is about
**$2.40/month**; batch saves about **$1.20/month**. Revisit at ten times the volume.

## Stack (continued)

### 2026-09-18 — S10 `ANSWER_MODEL` becomes `claude-sonnet-5`
**Why:** `.env.example` specified `claude-sonnet-4-6` at $3/$15 per MTok. `claude-sonnet-5` is
$2/$10 — newer and cheaper, with no tradeoff. `ORGANIZE_MODEL=claude-haiku-4-5` was already
correct. Checked against the live model reference on 2026-09-16, not from memory.

## Environment / config (continued)

### 2026-09-18 — E3 `schema.sql` becomes fully idempotent and `migrate.ts` stops refusing a partial schema
Every statement becomes `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`, so
`npm run db:migrate` is safe to re-run and can add a table to a live database.
**Why:** `README.md:52` recorded that the migration was initial setup only, "not an upgrade
mechanism for later schema changes", and it refuses a partially existing schema — so adding
`model_calls` in 3a and `quick_calls` in 3b was impossible without a rebuild that would destroy
the capture corpus. Idempotency is the right mechanism at this scale; a numbered-migrations
table is more machinery than a single-user project needs.

---

# 2026-09-18 — Slice 3a review: implementation choices recorded

Made by Codex while implementing `docs/slice-3a-spec.md`, beyond what the spec required.
Reviewed and accepted in the planning terminal. Recorded because each one is load-bearing
for SP2 and non-obvious enough that a later change could quietly undo it.

## Spend protection (continued)

### 2026-09-18 — SP3 The provider SDK is constructed with `maxRetries: 0`
**Why:** the Anthropic SDK retries 408/409/429/5xx twice by default, *inside* the SDK, where
the per-run counter cannot see it — so one guarded call could silently become three billed
requests. Retries off makes `MAX_CALLS_PER_RUN` an honest count and matches the `AGENTS.md`
rule that a breach stops rather than backs off. **Never re-enable retries in
`lib/model/anthropic.ts`**; if retrying is ever wanted, it goes through `complete()` so each
attempt passes the guard.

### 2026-09-18 — SP4 Model calls are serialized by a Postgres advisory lock (`lib/db/model-call-lock.ts`)
The daily-cap check, the provider request, and the `model_calls` insert run under
`pg_advisory_lock`, so two processes cannot both read "499 calls today" and both proceed.
**Why:** without it the daily cap has a check-then-act race across processes — the cron and a
manual preview running together could overshoot it. Cost: model calls never run in parallel,
and a slow provider response holds one pool connection for its duration. Acceptable at
single-user volume; revisit if Stage 1 ever needs parallel calls for speed.

### 2026-09-18 — SP5 Every billed response is logged before it is validated
A refused, truncated (`stop_reason` other than `end_turn`), or schema-invalid response is
still written to `model_calls` first, then rejected.
**Why:** the provider bills it either way. Logging only successful calls would make the cost
log and the daily cap undercount exactly the calls most likely to be repeated.

## The organiser pipeline (continued)

### 2026-09-18 — P4 Stage prompts state that the user message is source material, not instructions
**Why:** captures are the user's own dictation and will eventually contain phrases like
"ignore that" or "forget the last part". Without this line, a capture could steer the
organiser that is supposed to be filing it.

### 2026-09-18 — P5 A preview run stops at the first failed capture
Any model error calls `stopModelRun()`, so every later call in that run is refused.
**Why:** conservative by design — it mirrors "a breach is a stop, not a backoff", and it
means a misconfiguration fails once rather than once per capture. The cost is that one bad
capture hides the results for every capture after it. Revisit for 3b, where the run is a
single all-or-nothing transaction anyway.

---

# 2026-09-18 — Slice 3a tested against real captures; revision 3a.1

Spec: `docs/slice-3a1-spec.md`. Six real captures were split for a total of under one cent, with
no vault writes. The model never invented content, but it split by sentence rather than by topic,
and three times it silently dropped the sentence framing everything else. Also found: the API
credit balance ran out mid-test, and the runner disguised it as `(preview error)`.

## The organiser pipeline (continued)

### 2026-09-18 — P6 Stage 1 is extractive: an item is a topic label plus exact quotes from the capture, with no free-text field
**Why:** the model's real job at this stage is deciding which of the user's sentences belong
together. Letting it also write prose gave it room to drop and to rephrase, and made its output
uncheckable. With quotes only, every piece of output is verifiable against the source, and
rephrasing moves to Stage 2, which writes the note text anyway.

### 2026-09-18 — P7 Code completes Stage 1 coverage: quotes are verified as substrings of the capture, and any unclaimed text becomes an `unassigned` item verbatim
Implemented as a pure function, `completeSplit()`, called inside `stage1-split.ts` so every caller
gets a complete split.
**Why:** 3a proved "never drop" cannot be enforced by instruction — the same prompt dropped the
framing sentence from one list and kept it in another. R1 requires code to hold the guarantee, and
the coverage check planned for 3b only covered items → filed; nothing covered capture → items.
This closes that gap. It also enforces R3 at Stage 1 in code: a quote not found in the capture is
rejected, so nothing invented can pass. The model can now group badly; it can no longer lose text
or add it.

### 2026-09-18 — P8 A topic is what one note would be about
Lists stay with the sentence that introduces them; examples with their point; corrections with what
they correct; follow-up references with what they refer to. Split only where content belongs in
different notes. Labels are short, lowercase, reusable categories — `things to buy`, not
`[Godfather]`.
**Why:** the 3a prompt said "single-topic" without defining it, so the model split every sentence
and list line into its own topic: a seven-sentence thought became seven items and a shopping list
became nine, with entries like "Monitors." carrying no hint they were things to buy. Filed as-is,
that would have produced notes titled "We need to look at small things."

### 2026-09-18 — P9 A self-correction keeps both the original statement and the correction, in order
**Why:** "the cable for my plugs, I don't know what it's called … it was an extension cable" should
not be collapsed to "extension cable" at the split stage — that discards the user's own words, and
the split stage is lossless by design. Stage 2 may phrase the resulting note as "extension cable";
that is a writing decision for 3b, and the source stays recoverable in `captures` either way.

## Environment / config (continued)

### 2026-09-18 — E4 Provider errors surface as HTTP status, error type, and the provider's message
A `ModelProviderError` in `lib/model/errors.ts`; `anthropic.ts` translates SDK errors into it, so the
SDK stays confined to one file.
**Why:** the runner replaced every error with `(preview error)` to avoid logging user text, which
also hid "your credit balance is too low to access the Anthropic API" — an operational message
containing nothing of the user's. That cost three failed runs and a debugging round. Provider
messages are shown; errors of unknown origin still show only their name.

## Measurement

### 2026-09-18 — M1 The word-coverage diagnostic is removed and replaced by claimed-character coverage from `completeSplit()`
**Why:** bag-of-words matching reported 94.3% while two whole sentences were missing, because their
common words ("I", "need", "to", "buy") appeared in other items. A metric that looks healthy while
content is being lost is worse than no metric.

## Observed, for 3b

### 2026-09-18 — O1 Wispr mis-transcribes names, and the same entity can arrive spelt differently across captures
"Vault and the Mynd" arrived as "Walt and the mind"; one colleague arrived as both "Dingerva" and
"Dingbra" in two captures about the same meeting.
**Why this is recorded:** Stage 2 must link captures by context, not by exact spelling, and must
never "correct" a transcription itself — that would be guessing, and guessing is adding
information. Mitigation on the input side: add product and people names to Wispr's personal
dictionary. The Dingerva/Dingbra pair (`917a2ef4-…`, `1946e6fd-…`) is kept as a real test case for
3b's cross-capture pooling.

---

# 2026-09-18 — Slice 3a.1 verified

## Build order (continued)

### 2026-09-18 — B6 Slice 3a.1 is complete and verified; 3a is done
`npm run split:check` passes all seven coverage cases with zero model calls. On real captures:
the movie list became one `movies to watch` item and the shopping list one `things to buy` item,
each with its framing sentence inside; the Walt capture split correctly into a day recap and a
product idea with its framing kept. Zero rejected quotes across every run. Cost about $0.0012 per
split — lower than 3a, because copying the user's words produces fewer output tokens than
paraphrasing them.
**Why it counts as done:** the two `unassigned` items that appeared ("What else do I need?",
"Right, okay,") are the P7 guarantee working on real data, not a failure: the model skipped text
and code restored it verbatim. Nothing was lost in any run.

## Carried into 3b

### 2026-09-18 — P10 Filler and questions-to-self attach to the item beside them — prompt change, not code
**Why:** the model skips verbal filler ("Right, okay,") and rhetorical questions ("What else do I
need?"). The guarantee restores them, but as standalone `unassigned` items — which in 3b would
reach the Quick Calls queue as unfileable noise. Deciding which neighbour a fragment belongs to is
a judgment, so it stays with the model (CP1); code keeps only the guarantee that nothing is lost.

### 2026-09-18 — P11 Code lowercases topic labels
**Why:** the model returned both `meeting with dingerva` and `meeting with Dingbra`. Labels are
the organiser's own text, never the user's words, so normalising them is safe for code — and 3b
relies on labels to notice that two captures are about the same thing. The spelling difference is
a separate problem (O1) that only Stage 2's reading of context can resolve.

### 2026-09-18 — P12 The split stays verbatim; trimming repetition and rewording belong to Stage 2 and the v2 tidy pass
Restatements ("This is my movie list" after "a list of movies I've been wanting to watch") and
wording that could be tightened are left intact by the split.
**Why:** the split is provably lossless only because it copies the user's words exactly (P6,
P7). Stage 2 writes the actual note and may rephrase and drop pure repetition, never adding
(R3). Rewriting a note that already exists is the tidy pass deferred to v2 by D1. Raised by the
human on 2026-09-18 as a known future refinement, not a v1 requirement.

---

# 2026-09-18 — Slice 3b planning (route, write, guarantees)

Spec: `docs/slice-3b-spec.md`.

## Folders

### 2026-09-18 — F1 The organiser never creates folders in v1; the areas are fixed
Journal, Mynd, Work, Personal, Inbox. New folders arrive only through a Quick Call the user
approves (slice 6). No code under `lib/organizer/` may call `createFolder`.
**Why:** raised by the human — a confused model tends to invent folders, because a new folder is
never *wrong* the way a bad existing choice is. A per-run cap only rations that failure; removing
folder creation from the organiser's path removes it. The model is a newsroom reporter: it files
into fixed sections and never invents one; the user is the editor. Supersedes the same-day pick of
"broad folders, capped at 3 per run", which the human reopened after raising this.

### 2026-09-18 — F2 Folders are subjects, never formats; topics become notes, not folders
No "Lists", "Meetings" or "Ideas" folders. "things to buy" is a note in Personal.
**Why:** format folders are the biggest cause of ambiguity — a meeting agenda is both a Meeting and
Work, and a model that cannot choose invents a third place. Subjects give each item one natural
home, and the 3a topic labels map onto notes rather than folders.

## Data model (continued)

### 2026-09-18 — DM9 A capture status `skipped`, ignored by the organiser forever and never deleted
Set by `npm run captures:skip -- <ids>`, only on `pending` captures. The capture smoke test marks
its own rows skipped after checking them.
**Why:** the inbox held test junk ("one", "two", "sdsd", six smoke-test rows) that the first real
run would have filed into the vault, and every future smoke test run would have added more. An
explicit status keeps them visible in the Captures log, needs no special-casing in the organiser,
and deletes nothing (CAP4). Status has always been the pipeline (DM1), so this is a new state, not
an edit to the capture.

## Environment / config (continued)

### 2026-09-18 — E6 `USER_TIMEZONE=Europe/London`, used only to decide a Journal entry's day
Invalid or missing fails closed.
**Why:** captures are stored in UTC, and Journal notes are titled by date. Without the user's zone,
a late-evening thought can land on the wrong day's page.

## The organiser pipeline (continued)

### 2026-09-18 — P13 Lists are written as Markdown checkboxes; the organiser never removes an item
An unticked item already on the list is not added again; an item ticked `- [x]` and mentioned
again is added fresh. The user ticks and clears items in the note view (slice 4).
**Why:** raised by the human — lists are temporary, and the vault only ever grows (D1, CAP4).
Checkboxes let a list show what is done without the organiser ever deleting anything, and they
answer the repetition problem for lists specifically.

### 2026-09-18 — P14 Stage 2 uses short per-run references (N1, I1, X1), mapped to real ids by code
**Why:** asking a model to copy UUIDs invites a mangled id, and a mangled id is either a failure or
— worse — a write to the wrong note. Code issues every reference and rejects any it did not issue.

### 2026-09-18 — P15 Confidence is categorical — `sure` or `unsure` — not a numeric score
The D2 ~90% target is measured per run as the sure rate.
**Why:** a model's self-reported probability is poorly calibrated, so a threshold on it would be
false precision. "Would you bet the user agrees?" is a question a model answers more honestly.

### 2026-09-18 — P16 An item the plan fails to place is queued (`not_placed`), not a reason to abort the run
**Revises `ARCHITECTURE.md`**, which said a coverage failure should abort and write nothing.
**Why:** both satisfy R1 — the item is preserved either way — but aborting blocks every other item
in the run and retries the same failure next run, indefinitely. D2 says the queue must never block
the 90%. After coverage, `filed + queued = items` is asserted in code.

### 2026-09-18 — P17 A placement naming a folder or note that does not exist is demoted to a Quick Call
**Why:** code never writes to a target it cannot find. This is also what enforces F1 on the output
side: a plan that invents a folder cannot get anything written into it.

### 2026-09-18 — P18 An organise run processes at most 10 pending captures, oldest first
**Why:** Stage 2 pools every item from the run into one call. Bounding the batch keeps its input
and its output within limits, so a large backlog is worked through over several runs rather than
failing one huge call.

## Cost (continued)

### 2026-09-18 — C7 Stage 2 receives full note bodies while the vault is small
Stage 2's input size is printed on every run.
**Why:** summaries alone cannot show which items are already on a list, so P13's no-duplicate rule
needs the body. At tens of notes this costs well under a cent per run. Revisit with embeddings
(C4) once the vault reaches around a hundred notes or Stage 2 input passes ~20K tokens.

## Stack (continued)

### 2026-09-18 — S11 Optional `ROUTE_MODEL` for Stage 2, defaulting to `ORGANIZE_MODEL`
**Why:** Stage 2 is where organisation quality is decided, and it runs once per run. If Haiku's
routing disappoints, trying Sonnet 5 there costs about a cent per run and is one env line, with no
code change — the swappable layer doing what S4 promised.

---

# 2026-09-19 — Slice 3b review, before first real run

`organize:check` passes 8/8 with zero model calls, including the injected-failure rollback (R2).
F1 holds by construction: nothing under `lib/organizer/` references `createFolder`. Beyond the
spec, Codex added `assertOutsideTransaction()`, so a model call inside a vault transaction is
impossible rather than merely avoided, and it re-locks and re-checks target folders and notes
inside the apply transaction.

## Carried into 3c

### 2026-09-19 — P19 The apply transaction must lock the run's captures and confirm they are still `pending` before writing
**Found in review:** `applyPlan` locks target folders and notes but not captures, and
`markCaptureProcessed` does not require `status = 'pending'`. Two overlapping organise runs would
both gather the same captures, both plan, and both write — duplicate notes and appended blocks.
A capture skipped between planning and applying would also still be filed.
**Why it waits for 3c:** nothing is lost either way (R1 holds), and overlap is impossible while
runs are started by hand one at a time. The cron in 3c is what makes two runs able to overlap, so
the fix must land before, or with, the cron: lock the captures `FOR UPDATE` inside the
transaction, require every one to still be `pending`, and roll back the whole apply if any is not.
**Until then:** never run two `organize` commands at the same time.

---

# 2026-09-19 — Slice 3b first real run; revision 3b.1

Spec: `docs/slice-3b1-spec.md`. Seven real captures, one dry run and one real run, about four cents
in total. The guarantees held throughout: nothing lost, nothing invented, no half-writes. The
quality did not.

## What the first real run left in the vault

### 2026-09-19 — O3 The first real run filed one item into the wrong note, and it stays there
The Mynd idea "the organizer could use two prompts instead of one" was filed `sure` into the Work
note "meeting with Dingerva". Nine Quick Calls are open, four of them sentence scraps.
**Why this is recorded:** it is the failure no code check can catch — the folder and the note both
existed — and append-only notes (D1) mean the organiser cannot undo it. The user will move the line
by hand once slice 4 adds note editing. Nothing was lost.

## Decisions made by the human

### 2026-09-19 — P23 The real run applies exactly the plan the user reviewed
`organize --dry` saves an applyable plan; `organize --apply <run file>` writes it with no model call,
after re-checking inside the transaction that every capture is still `pending` and every target
still exists.
**Why:** the dry run and the real run of the same seven captures disagreed on the two most important
calls — whether Dingerva and Dingbra share a note, and whether the "two prompts" idea was filed. The
user approved one plan and got a different, worse one, which makes review meaningless. Applying the
reviewed plan exactly restores it, and the capture lock it needs is the P19 fix, so one mechanism
solves both. (Considered and rejected: only lowering randomness, which reduces the variation but
does not guarantee that the reviewed plan is the written one.)

### 2026-09-19 — S12 Stage 2 routes on `claude-sonnet-5`; splitting stays on `claude-haiku-4-5`
**Why:** the misfile was a confident judgment error in routing, the step where organisation quality
is decided, and it runs once per run — roughly a cent more per run, about $0.30 a month at two runs
a day. S11 made this a one-line env change. To be compared against Haiku on the same seven captures
with `route:preview` before being relied on.

### 2026-09-19 — O2 Name mismatches from transcription are not engineered around
**Why:** the human's call — "Dingerva" and "Dingbra" are one person misheard by Wispr, and the right
fix is at the input, in Wispr's personal dictionary, not in organiser logic. Worth knowing: the dry
run did link the two from context alone, so the model can do it; it just does not do it reliably.

## Derived decisions, flagged for review

### 2026-09-19 — P20 Randomness is at its minimum (`temperature: 0`) for split and route, only on models that accept it
A per-model capability table in `lib/model/capabilities.ts`; unknown models get no temperature.
**Why:** by default the model samples, so identical input gives different plans. Haiku accepts
`temperature`; Sonnet 5 rejects sampling parameters outright, so sending it there would fail every
call. This reduces variation; P23 is what guarantees the reviewed plan is the written one.

### 2026-09-19 — P21 A sentence is never split, and a leftover with only one possible home joins it — code, in `completeSplit()`
**Revises P10**, which said attaching a leftover is always a judgment. It is only a judgment when
there is more than one candidate. A leftover between two parts of the same item, or at the edge of
the capture next to a single item, has exactly one home, and code attaches it. A leftover between
two *different* items stays `unassigned` for the user.
**Why:** in the real run, four of nine Quick Calls were scraps like "Remember I told you" and
"? Now I know what to speak to him about." — pieces of sentences the model quoted only in part. The
guarantee preserved them, but as noise. Both rules only move the user's own text between items;
nothing is added or lost.

### 2026-09-19 — P22 Stage 2 keeps qualifiers, reasons and examples, and links captures only when the text shows a shared subject
**Why:** "I need to buy shoes, but I am not sure" became `Shoes`, and "house, then grocery, then
list" became "a specific location". Nothing was invented, but meaning was lost — the kind of
dropped information the D3 grader exists to measure. Separately, the misfile linked a product idea to
a work meeting only because they arrived together. `sure` now requires the item's own words to
support the destination.

### 2026-09-19 — L1 "Unsure" on a new kind of item is correct behaviour, not something to tune away
Mum and the dentist went to Quick Calls because no "things to do" note exists yet.
**Why:** this is the D2 learning loop working as designed. The user answers once, the answer becomes
a rule (slice 6), and the next such item is `sure`. Prompting the model to be confident about homes
that do not exist would reintroduce exactly the confident misfiling P22 targets.

## Tooling

### 2026-09-19 — T1 `route:preview` replays any captures, in any status, against either model, and never writes to the vault
Flags: `--no-notes` routes as if the vault were empty; `--route-model` overrides the Stage 2 model
for one run.
**Why:** the first real run marked the seven test captures `processed`, so `--dry` could no longer
reach them. Tuning prompts and comparing models needs a fixed set of inputs replayed identically,
without ever touching the vault.

### 2026-09-19 — P19 superseded by P23 — the capture lock lands in 3b.1, not 3c
`markCaptureProcessed` now also requires `status = 'pending'`, so no path can re-process a capture.

---

# 2026-09-19 — Slice 3b.1 results and model comparison; revision 3b.2

Spec: `docs/slice-3b2-spec.md`. Replaying the seven test captures on Haiku after 3b.1: no sentence
scraps, qualifiers and examples kept, sure rate 69% (from 40%). New problems: an invented date,
tasks filed into the Journal, two themes merged into one note, and one rambling thought split into
four Quick Calls. The Sonnet 5 comparison failed outright.

## Observed

### 2026-09-19 — O4 First observed breach of R3: an invented, wrong date
From "meeting with Dingerva on the 12th", Haiku wrote "Meeting scheduled for 2026-09-12" — in the
note title and the body. The user never said a month or year, and dictated this on 18 September, so
"the 12th" almost certainly meant October: the invented date was also wrong. The route prompt
already forbade adding dates.
**Why this is recorded:** it proves R3 cannot rest on instruction alone for the kind of fact that
does the most damage, and led directly to P24.

### 2026-09-19 — C8 Correction to S12's cost estimate: Sonnet 5 thinks by default
S12 estimated "about a cent more per run". Sonnet 5 runs adaptive thinking when `thinking` is
omitted, and thinking is billed as output: it used all 8,000 output tokens without finishing,
`stop_reason: max_tokens`, $0.087 per attempt — two attempts, $0.17, no usable result. Measured
Haiku routing on the same input: 1,104 output tokens, $0.008.
**Why this is recorded:** cost estimates for any model with default thinking must include thinking
tokens. At full strength, Sonnet routing would cost roughly $7–12 a month and need a higher token
cap — incompatible with the 80–90% margin target.

## Decisions made by the human

### 2026-09-19 — P24 No new numbers: any number the organiser writes must appear in what the user said — enforced in code
Digit runs in written blocks, and in new notes' titles and summaries, are checked against digit runs
in the source item text, after stripping leading zeros. A mismatch queues the item as a Quick Call
with reason `added_detail`. The one exemption: a Journal note title equal to the item's local date,
which code produces.
**Why:** O4. Numbers are the one kind of fact code can verify exactly — said or not said — and
invented numbers do the most harm: a wrong meeting date, time, price or amount. This moves that part
of R3 from instruction to guarantee. Accepted cost: a number spoken as a word ("twelfth") and written
as digits becomes a Quick Call — the safe side to be wrong on. Invented *words* remain the D3
grader's job.

### 2026-09-19 — F3 Tasks is a sixth fixed area
Areas: Journal, Tasks, Mynd, Work, Personal, Inbox. Amends F1 (six areas, still fixed, still never
created by the organiser) and makes one principled exception to F2.
**Why:** raised by the human after "call mom" and "book the dentist" were filed `sure` into the
Journal. Tasks are not a format like "Lists": whether something is an *action* is the central
distinction of GTD (IA2) — actions get their own place, separate from reference material. Journal
becomes reflections only. Tasks are checklist notes per area of life, with timing kept exactly as
spoken.

### 2026-09-19 — S13 Routing runs on Haiku 4.5 with a thinking budget (default 2,048 tokens); supersedes S12
**Why:** Haiku without thinking did well after 3b.1, and its remaining errors were judgment calls a
little reasoning should help with. Haiku supports thinking with a budget, which steers how much it
thinks — more control than Sonnet 5's adaptive thinking, and no new provider. About $0.018 per run,
roughly $1.10 a month. The budget is a target, not a hard cap; `max_tokens` remains the ceiling.

### 2026-09-19 — M2 Models compared for routing; a second provider only if Haiku with thinking still misjudges
Checked 2026-09-19 against the providers' own pricing pages, per million tokens: Haiku 4.5 $1/$5;
Sonnet 5 $2/$10; Gemini 3.8 Flash $0.75/$3.75 until 31 Dec 2026, then $1.50/$7.50, with thinking
always on at level low/medium/high; Gemini 3.5 Flash-Lite $0.30/$2.50; OpenAI GPT-5 mini $0.25/$2.00.
**Why this is recorded:** every option costs between about $0.35 and $1.40 a month for routing, so
price does not separate them — quality on real captures does, and only a replay on the same captures
can show that. A second provider also means the user's private thoughts go to a second company under
its data terms (Gemini's free tier uses content to improve Google's products; its paid tier does not).
Shortlist if needed: Gemini 3.8 Flash and GPT-5 mini, via a `lib/model/` adapter as S4 intended.

## Derived decisions, flagged for review

### 2026-09-19 — P25 On Haiku, thinking and `temperature` are incompatible: split keeps temperature 0 without thinking; routing thinks without temperature
Amends P20. Per Anthropic's docs, on Haiku 4.5 "`temperature` and `top_k` are incompatible with
thinking."
**Why:** routing therefore varies somewhat from run to run. That is acceptable because P23 applies
exactly the plan the user reviewed; for unattended runs (3c), the variation is accepted.

### 2026-09-19 — P26 The route prompt keeps relative dates as spoken, one theme per note, and a continuing thought together
**Why:** O4; the "organizer prompts and user involvement" note that joined two themes (R4 — a title
needing "and" is two notes); and one rambling thought split into four Quick Calls, each proposing its
own new note.

### 2026-09-19 — DM10 Folder descriptions are editable with `npm run folders:describe`
**Why:** DM2 says folder behaviour changes by editing its description, but the seed deliberately never
overwrites an existing one, so there was no way to make that edit. This is a user tool; it changes
descriptions only and cannot create, rename or move a folder, so F1 holds.

### 2026-09-19 — P24a P24 is applied per digit run, with no exception for zero minutes
From "at 9", `09:00` is queued `added_detail`: it is two numbers, and the `00` was never said.
**Why:** raised by Codex, which found that `docs/slice-3b2-spec.md` contradicted itself — its rule
rejected `09:00` while its test case expected it to pass. The rule wins. "At 9" does not specify 9:00,
P26 already tells the model to keep times as spoken, and an exception would special-case a rule whose
value is being exact. The test case was a spec error, now corrected.

---

# 2026-09-20 — Slice 3b.2 reviewed; sequencing corrected

## Build order (continued)

### 2026-09-20 — B7 Stop revising organiser quality after 3b.2; ship 3c, 4 and 5 before tuning again
**Why:** the human asked for a recap because they were losing track, and the recap showed the drift:
three revisions deep in slice 3b, tuning filing quality against **seven** test captures, while the
vault still has no screens. Two reasons that ordering is backwards — organiser quality has no finish
line and needs fifty real captures to tune honestly, and that corpus only appears once the app is
rewarding to open, which is slice 4. The mess already in the vault (one misfiled line, nine open
Quick Calls) also cannot be cleaned until slices 4 and 6 exist. Revisit organiser quality once there
is a real corpus.

### 2026-09-20 — B8 Slice 3b.2 passes its free checks; the real-data replay is the remaining gate
12 split cases and 19 organize cases, zero model calls, typecheck and lint clean. Beyond the spec,
routing on a non-budget model now fails fast rather than spending — which would have caught the
Sonnet failure for free.

## Process (continued)

### 2026-09-20 — PR3 `docs/STATE.md` holds the one-page picture; `DECISIONS.md` stays the full history
Rewritten at the end of each session: what works, what is next, what is in the vault, known issues,
commands.
**Why:** the decision log passed a hundred entries and stopped being readable as a status report. A
human returning after a break, or a fresh session, needs the picture in thirty seconds and the
history only when a specific decision is in question.

---

# 2026-09-20 — Slice 3b.2 verified on real data

### 2026-09-20 — B9 Slice 3b.2 passes; organiser quality work is banked until there is a real corpus
Replaying the seven test captures (`--no-notes`, $0.033): **sure rate 92%** against D2's ~90% target,
one Quick Call out of 13 items, and `added_detail 0 / invalid_target 0 / not_placed 0`. Both gates
passed: "on the 12th" stayed as spoken instead of becoming an invented 2026-09-12 (P24, P26), and the
tasks landed in Tasks as checkboxes with "next week" intact (F3, P13). Qualifiers survived — "Shoes,
but I am not sure", the spiders' reason, the Goodwill Hunting reason.
**Why banked:** per B7. Every remaining problem is quality, not a broken guarantee.

### 2026-09-20 — O5 Known organiser-quality issues, for the quality pass after slice 5
Recorded from the 2026-09-20 replay (`.runs/2026-09-20T13-27-11…json`), in order of seriousness:

1. **Two themes in one note (R4).** A Mynd note titled "user involvement in organizing" also held
   the cable-deduplication and repeatability items from a different capture. The title named only one
   theme, which hides the merge better than last run's "X and Y" title did. P26's one-theme rule is not
   holding; the title may need to be the test — if the title cannot honestly cover every item in the
   note, it is more than one note.
2. **A conditional became an assertion.** "if the cable has been mentioned before and I've mentioned
   it again" was written as "The cable has been mentioned before and I've mentioned it again" — a
   hypothetical rule turned into a claim that it happened. No number is involved, so P24 cannot see
   it; this is the class of quiet meaning change the D3 grader exists to measure.
3. **Doubts still dropped selectively.** "I don't know if that's something that we should be doing
   right now, but…" lost its first clause, while "Shoes, but I am not sure" kept its qualifier in the
   same run. P22 holds unevenly.
4. **Conversational asides get filed as content.** "After looking at this example, I could paste the
   logs of the other ones too" is the user talking to the assistant, and it was filed `sure` into a
   Mynd note. There is no notion of a capture, or part of one, being conversation rather than
   material. Worth a product decision, not just a prompt line.
5. **A Quick Call offered one option**, where D2 asks for two or three.
6. **Cost per run rose** from $0.019 to $0.033 with a 2,048-token thinking budget — about $2/month at
   two runs a day. Acceptable, and worth re-measuring if the budget changes.

---

# 2026-09-20 — Deploy inserted before slice 4

### 2026-09-20 — B10 Deploy to Railway before slice 4; then slice 4, then 3c
Spec: `docs/slice-deploy-spec.md`.
**Why:** capture only worked while the laptop was awake running `npm run dev` with the phone on the
same Wi-Fi, so a thought on the train was simply lost. B7 banked the organiser-quality work in order
to build a real corpus, and that corpus cannot grow until capture works anywhere. Deploying also gives
3c's cron somewhere to run that is not the laptop, and brings HTTPS, without which the app cannot be
installed to a home screen (B3). (Considered and rejected: slice 4 first, which shows the vault sooner
but leaves capture laptop-bound; and 3c as a local cron, which automates the one thing already
triggerable by hand while solving neither problem.)

### 2026-09-20 — SEC1 The `SECRET_TOKEN` is regenerated as part of deploying
**Why:** the current value was pasted into a planning conversation on 2026-09-17 via an editor
selection, so it exists in that transcript. It is acceptable as a local-development lock and
unacceptable as the only lock on a public URL (S7).

### 2026-09-20 — SEC2 `/api/health` is the one unauthenticated endpoint, and returns only `{"ok":true}`
**Why:** the platform needs to know whether the app is alive, and a healthcheck that cannot be reached
without a token is useless. Because it is the only open door, it must be incapable of leaking
anything: no counts, no versions, no configuration, no database read.

### 2026-09-20 — SEC3 Vault screens fetch their data from the browser with the token, never during server render
**Why:** the token gate is client-side (S8), so a server component that read the database while
rendering would hand notes to anyone who opened the public URL. Slice 2 already works this way; slice 4
must keep to it. This is the most likely way a later slice could quietly undo S7.

### 2026-09-20 — E7 Railway builds with `npm install`, not `npm ci`
**Why:** the first deploy failed — `npm ci` requires `package-lock.json` to match `package.json`
exactly, and the lock was missing `@emnapi/runtime` and `@emnapi/core`. Those are optional
dependencies of sharp's wasm variants (sharp arrives with Next 16), and **npm on Windows cannot
record them**: `npm install` did not add them, and neither did `npm install --os=linux --cpu=x64`.
Any lock file generated on this machine will keep failing `npm ci` on a Linux container.
**Trade-off accepted:** `npm ci` reproduces the lock exactly; `npm install` may resolve newer
versions inside the existing semver ranges at build time. For a single-developer MVP that is a fair
price for removing a whole class of build failure. Revisit if a build ever breaks from an unexpected
dependency bump — the fix then is to generate the lock in a Linux container (CI or Docker), not to
hand-edit it.

### 2026-09-20 — B11 Deploy is done: Mynd is live at https://mynd-production-c3eb.up.railway.app
Verified on phone and laptop. Railway redeploys on every push to `main`.
**Why it counts as done:** capture no longer depends on the laptop being awake, which is what B7's
plan needed — the user can now dictate at work and through the day, and the corpus grows on its own.
Next: slice 4 (vault and note screens), then 3c (cron).

### 2026-09-20 — SEC4 The `SECRET_TOKEN` must be rotated again, and the `.env` token line kept unselected in the editor
**Why:** the rotated token was sent into the planning conversation on 2026-09-20 by the IDE's
automatic selection context, the same way the original leaked on 2026-09-17. It is now the only lock
on a public URL holding private notes (S7), so a leaked value matters more than it did locally. The
durable mitigation is behavioural: never leave that line highlighted, since the editor forwards the
selection without being asked.

---

# 2026-09-20 — Slice 4 planning (the screens)

Spec: `docs/slice-4-spec.md`.

### 2026-09-20 — UI1 Three screens: vault home → folder → note, navigated by tapping
**Why:** it mirrors how the vault is actually shaped (six areas, notes inside them) and needs no
search or filtering to be useful at this size. `GET /api/vault` returns folders and note metadata in
one call and the folder screen filters in the browser — a second endpoint would buy nothing at tens
or hundreds of notes.

### 2026-09-20 — UI2 The human may edit a note; the organiser still may not
Tapping a checkbox and Edit mode both rewrite the note body.
**Why:** D1 ("never rewrite a note") is a constraint on the *AI*, because a model rewriting prose it
did not write is how content gets silently lost. The user editing their own note is the opposite —
it is CP2's correction-not-construction, and it is what finally lets the misfiled line from O3 be
removed. Captures stay immutable regardless, so the original words are always recoverable.

### 2026-09-20 — UI3 Saving a note carries its last-modified time and is refused on conflict (409)
**Why:** this is the first code in the project that can overwrite a note instead of appending. The
organiser appends on its own schedule, so a note left open on the phone could otherwise wipe whatever
was added while it sat there. The check and the write happen in one transaction, so the race cannot be
won. On conflict the screen shows the current text rather than choosing for the user.

### 2026-09-20 — UI4 Folder colours fall back to a palette keyed by slug when the column is null
**Why:** `mynd`, `work`, `personal` and `tasks` were created without colours, and a UI fallback avoids
inventing another command to set them. The database value always wins, so DM2's principle — folder
configuration lives in the row — is intact.

### 2026-09-20 — UI5 Mynd is installable, with generated icons rather than committed binaries
**Why:** B3 deferred the manifest until there was HTTPS and a shell worth installing; deploying
delivered both. Generating the icon from JSX (`ImageResponse`) keeps binary assets out of the repo and
means no one has to draw anything. If that proves awkward to wire into the manifest, two small PNGs are
an acceptable substitute — the requirement is an installable app with a recognisable icon.

### 2026-09-20 — B12 Slice 4 is complete and verified on the live site
Checked against the running app with no token: the public HTML contains no note content — "things to
buy", "movies to watch", "Dingerva", "Shenzhen", "dentist" and "protein" all absent from 7,780 bytes
of shell — and `/api/vault`, `/api/captures` and `/api/note/<id>` all return 401. `/api/health`
returns only `{"ok":true}`; the manifest serves with 192 and 512 icons. The human confirmed the
screens work on phone and laptop.
**Why it was checked live rather than read:** SEC3 was the one way this slice could have quietly
published the vault to the internet, and reading the code is not the same as reading what the server
actually sends.

### 2026-09-20 — PR4 Terminal commands given to the human must be PowerShell, not bash
**Why:** two verification commands were handed over as `curl … | grep …`, which fails in PowerShell —
there is no `grep`, and `curl` is an alias for `Invoke-WebRequest` with different flags. The human hit
four errors in a row on commands that were never going to work. Either write PowerShell, or run the
check in this terminal, which has a real bash and can reach the live URL itself.

---

# 2026-09-20 — Slice 3c planning (the cron)

Spec: `docs/slice-3c-spec.md`.

### 2026-09-20 — J1 The schedule is a second Railway service that runs the organiser and exits
Same repo, its own start command (`npm run organize:cron`), cron `0 7,19 * * *` UTC, no domain.
**Why:** a cron on the laptop only fires when the laptop is awake, which defeats the point. A separate
service keeps the organiser **off the public surface** entirely — no `POST /api/organize-now`, so
there is no new door on a URL that anyone can reach. (Considered and rejected: an endpoint plus an
external trigger, which would later allow an "Organise now" button but adds a public door now.)
Overlap with a manual run is already safe because the apply transaction locks the captures and
requires them still pending (P19/P23).

### 2026-09-20 — J2 Blame the capture, not the provider
A `ModelProviderError` (rate limit, no credit, auth, 5xx) marks nothing and the next run retries. Any
other failure on one capture marks **that capture** `failed`, and the next run proceeds without it.
**Why:** P5 stops a run at the first failure, which is right when a human is watching and wrong when
nobody is: one unusable capture would silently block every future run and the vault would just stop
filling. Distinguishing the two causes is what makes marking safe — a rate limit is not the capture's
fault and must never brand it. Marking then stopping (rather than continuing through the batch) avoids
weakening the spend guard, which refuses every later call in a run after a failure; the cost is at most
one run's delay. A `failed` capture is not deleted and not hidden: it shows in the Captures log with
its text intact (CAP4, DM1).

### 2026-09-20 — DM11 An `organize_runs` table records every run, written outside the apply transaction
Trigger, status, counts, cost, the blamed capture if any, and a short operational error string.
**Why:** an unattended organiser that quietly stops is the worst failure mode available — you would
notice weeks later, having assumed your thoughts were being filed. The record is written outside the
transaction on purpose: a rolled-back run must still leave evidence that it tried, which is precisely
the case worth seeing. The `error` string holds the stage and the provider status only, never capture
text, because it is shown on a screen and may reach logs.

### 2026-09-20 — J3 The vault home shows "last organised …" from the newest run record
**Why:** Railway keeps logs, but nobody goes looking at logs for something they assume is working. One
line on the screen you already open turns a silent failure into an obvious one.

### 2026-09-20 — J4 Dry runs remain previews; record actual manual and cron runs only
`organize --dry` does not insert `organize_runs` or mark a capture failed. Existing model-call
accounting and the local review file still apply. Actual manual runs, including applying a reviewed
plan, and cron runs record their result outside the apply transaction.
**Why:** explicitly confirmed by the human while implementing 3c; previewing a plan must not change
capture status or present a preview as the last completed organisation.

---

# 2026-09-21 — First cron run failed; revision 3c.1

Spec: `docs/slice-3c1-spec.md`. The first scheduled run cost $0.056 and recorded `route failed.`
because the route call hit exactly 8,000 output tokens — our own ceiling — and was truncated.
Railway's default restart-on-failure policy then retried it, spending about $0.10 in twenty minutes
before the human set the policy to Never.

### 2026-09-21 — SP6 `MAX_TOKENS_PER_CALL` rises to 16,000, and the route call asks for it
**Why:** nine captures produce a plan that does not fit in 8,000 output tokens, and the 2,048-token
thinking budget is spent from the same allowance. Checked against the Models API, Haiku 4.5 allows
**64,000** output tokens, so 8,000 was our own cap being wrong rather than a model limit. Behaviour of
the guard is unchanged — it still refuses anything above the ceiling and still fails closed when a
limit is missing — and cost is only ever what is actually produced. The split stays at 8,000; its
largest output to date is 183 tokens.

### 2026-09-21 — DM12 `model_calls` records `thinking_tokens`
**Why:** the failure could not be diagnosed from our own data. `model_calls` stored total output only,
so there was no way to tell whether thinking or the plan consumed the 8,000 tokens — and the answer
decides whether to raise the ceiling or cut the thinking budget. The API returns
`usage.output_tokens_details.thinking_tokens` and we were discarding it. Measure before tuning
`ROUTE_THINKING_BUDGET`.

### 2026-09-21 — J4 A truncated route call retries once within the same run, with half the batch
Only on `stop_reason: max_tokens`, only once, reusing the Stage 1 results already in hand so no capture
is split twice. A provider error, a schema failure or a refusal still triggers no retry.
**Why:** J2 deliberately blames no capture for a Stage 2 failure, which left a gap: the same batch is
retried on the next schedule and truncates identically, unattended, at four cents a time — the vault
silently stops filling. Halving the batch inside the run recovers from *our* budget being wrong without
retrying the model into working, which is what the no-retry rule in `AGENTS.md` prohibits. The captures
left out stay `pending` for the next run.

### 2026-09-21 — J5 The cron service's Restart Policy must be **Never**
**Why:** `jobs/organize-cron.ts` exits non-zero on failure so Railway shows the run red (J1). Railway's
default "On Failure" policy reads that exit code and restarts the container — up to ten times on this
plan — and every attempt is a real, paid organise run. A single genuine failure became several in
twenty minutes. One attempt per schedule, then wait, is the whole intent of J2.

### 2026-09-21 — B13 The cron works: nine captures organised unattended
Run records: `19:36 failed (route truncated, $0.056)` → `19:51 ok — 9 processed, 10 filed, 3 queued,
6 notes created, 1 appended, $0.046` → `19:56 nothing_pending, $0.000`. The vault went from 5 notes to
11; `mynd` grew from 1 to 6 and the first `tasks` note appeared. Path 2 is closed: thoughts dictated at
work filed themselves with no terminal involved.
**The caveat worth recording:** the successful run was one of Railway's restart-policy retries, which
J5 has now disabled. It succeeded by chance — routing runs with thinking and is therefore sampled
(P25), so the second attempt produced a shorter plan that happened to fit under the 8,000-token
ceiling. With Restart Policy correctly set to Never, that first failure would have stood and nothing
would have been organised for twelve hours. This makes J4 (halve the batch and retry once, in-run, only
on truncation) the deliberate replacement for blind container restarts, rather than a nicety.

---

# 2026-09-21 — Slice 5 planning (Ask)

Spec: `docs/slice-5-spec.md`.

### 2026-09-21 — A1 Ask sees organised notes and not-yet-filed captures, the latter labelled
**Why:** as `ARCHITECTURE.md` specified. The organiser runs twice a day, so notes-only would leave a
thought dictated this morning invisible until tonight — Ask would be behind the user's own thinking.
Labelling unfiled captures keeps the distinction honest, and the prompt requires an answer resting on
one to say so.

### 2026-09-21 — A2 The answer job runs on `claude-sonnet-5` with thinking disabled
**Why:** R5 — never fabricate, say "not in your notes" — is the hardest instruction in the product, so
it gets the stronger model. But thinking is what made Sonnet cost $0.087 and truncate in 3b.1, and
answering from supplied sources is careful reading rather than hard reasoning. Thinking off puts a
question at roughly one to two cents. Sonnet 5 rejects sampling parameters, so no `temperature` is sent
either. Revisit if answers show sloppy grounding — the lever is one line.

### 2026-09-21 — A3 Ask has its own tab, with a history of recent questions
Each row shows the question and a trimmed answer, expanding on tap to the full answer and its cited
notes.
**Why:** the human asked for the history specifically, and gave the reason — the questions people ask
are the clearest signal of what they actually want from the vault. Stored questions are also the
evidence for whether R5 holds in practice: the "not in your notes" rows are the interesting ones.

### 2026-09-21 — A4 Citations are enforced in code: an answer with no valid citation becomes "not in your notes"
Citations naming a reference code never issued are dropped; if none survive, `answered` is forced to
false and the answer shown is exactly "Not in your notes."
**Why:** an answer with no source is indistinguishable from an invented one, so R5 cannot rest on the
prompt alone. Code cannot verify that an answer *follows* from its sources, but it can verify the
sources are real and that at least one was used — and it can refuse to display an unsourced answer.

### 2026-09-21 — A5 P24 (no new numbers) is deliberately NOT applied to answers
**Why:** "You have 3 things left to buy" is a correct answer whose `3` appears in no note. Counting and
summarising are legitimate in answering, where in note-writing they never were, so the rule that made
note-writing safe would reject good answers here. Instead the prompt forbids figures the notes do not
contain, citations are shown so any figure can be checked against its source, and the D3 grader
(slice 7) is the right place to measure it. Recorded because the temptation to reuse P24 here is
obvious and wrong.

### 2026-09-21 — DM13 An `asks` table stores every question, answer, citation set and cost
**Why:** A3 needs the history, and the table doubles as the record of how well R5 holds and what the
user actually wants to know. Every ask is stored, including unanswered ones. Ask writes nothing else —
no notes, no folders, no captures — so a question can never change the vault.

---

# 2026-09-21 — v2 roadmap note

### 2026-09-21 — V2-1 Post-v1 differentiators (from the Karpathy method, validated by askglitch traction)
1. **Lint** — background surfacing of contradictions, staleness and thin coverage in the vault.
   *The capability is already proven in the retrieval test.*
2. **Digest** — scheduled weekly synthesis, doubling as a re-engagement hook.

**Deliberate divergence from the method:** Karpathy's version has the AI own Layer 2 and tells the
user not to edit it. Mynd keeps the correction loop instead — **ownership without labour** (CP2).

**Our edges over the method:** voice capture, the fidelity guarantees (R1–R5 enforced in code), and
UI / mobile / cross-device. These are the parts that make it usable by someone who is not a developer.

**Status:** post-v1. Not to be built into the current slices; recorded so the v1 work does not
foreclose it.

---

# 2026-09-21 — Slice 5 verified live; UI revision 5.1

### 2026-09-21 — B14 Slice 5 works: R5 holds on real questions
Four live questions, roughly a cent each. "when is my dentist appointment?" returned **"Not in your
notes."** — there is a task to *book* the dentist and no time was ever dictated, so inventing one was
the available failure and it did not happen. "what did I say about the Dingerva meeting?" answered
with "Meeting on the 12th", keeping the partial date exactly as spoken rather than resolving it (P26).
A question about an unfiled capture was answered and labelled "Based on an unfiled capture" (A1).
Citations linked to the right notes and each answer showed its cost.
**Two things the answers incidentally proved:** the model reads checkbox state correctly ("Extension
cable, Shenzhen sauce, and Chair are already checked off as done"), and it surfaced "Dual Switch Mouse
(listed twice)" — the O5 repetition problem appearing in real data rather than in a test.

### 2026-09-21 — A6 An answer truncates and expands in place: one element, two states
**Why:** the collapsed preview and the full answer were separate blocks, so expanding a row showed the
same text twice.

### 2026-09-21 — A7 The ask you just made renders expanded; a fresh page load collapses everything
**Why:** raised by the human — hiding an answer you requested two seconds ago behind a tap is
backwards. Collapsing is for history, not for what you are currently reading.

### 2026-09-21 — A8 Unanswered asks are stored but not listed
`GET /api/asks` returns answered asks only; the row is still inserted for every ask. An unanswered
result shows at ask time as a warning above the history, styled as information rather than an error.
**Why:** the human asked for unanswered results to stay out of the history list. DM13's reason for
storing them — they are the record of what the vault could not answer, and the evidence that R5 holds
— is preserved by keeping the row and changing only what the list displays. A truthful "I don't know"
is the feature working, so the UI must not dress it as a failure.

### 2026-09-21 — B15 Slice 5.1 verified; all three original paths are live
Capture, organise, view and ask all work on the live URL, with the organiser running itself at 07:00
and 19:00 UTC. Nothing in daily use needs a terminal.
**State at close:** 11 notes across six areas, 16 captures filed, 6 waiting for the next run, 12 open
Quick Calls, 6 questions asked (4 answered), 5 organise runs, $0.473 of model spend in total since the
project began.
Next: slice 6 — Quick Calls and the learning loop, which is where CP2's "correction, not construction"
stops being a principle and becomes a mechanism.

---

# 2026-09-22 — Cron failures were a config mismatch

### 2026-09-22 — E8 A Railway service's variables must be updated on EVERY service when a limit changes
Two cron runs failed with `route failed.` and no `route` row in `model_calls`. Cause: 3c.1 raised
`MAX_TOKENS_PER_CALL` to 16,000 and the route call now asks for it, but the **cron service** still had
8,000, so the spend guard refused the call before it reached the provider. Splits ask for 8,000 and
were allowed, which is why every run got most of the way and then stopped.
**Why it is recorded:** the guard behaved perfectly — it refused, spent nothing on the refused call,
wrote nothing, and left the captures pending — but a variable set on one of two services produced a
silent daily failure. Any future limit change is a change on the web service *and* the cron service.

### 2026-09-22 — J6 (carry into slice 6) Guard refusals belong in the run record, not only in the logs
`runError()` collapses every non-provider failure to `"<stage> failed."`, so the record said
`route failed.` while the actual reason — "Model call refused: MAX_TOKENS_PER_CALL exceeded" — existed
only in Railway's logs.
**Why:** guard refusal strings are the project's own text, naming a limit and nothing of the user's, so
they are safe to store and display. The run record is what a human actually looks at; a cause that
lives only in a log is a cause nobody reads. One line, folded into slice 6 rather than its own
revision.

---

# 2026-09-22 — Slice 6 planning (Quick Calls and the learning loop)

Spec: `docs/slice-6-spec.md`.

### 2026-09-22 — Q1 Resolving a Quick Call appends the item text verbatim; no model call
Code adds a `- [ ] ` prefix when the target is a checklist note (P13), and nothing else.
**Why:** resolving should be instant, free and completely predictable — the user has just told the
system where something goes, and introducing a model call there adds cost and a failure path to an
action that feels like a button press. The words are already the user's own (Stage 1 is extractive,
P6), and slice 4's Edit mode is there if the wording needs tidying.

### 2026-09-22 — Q2 The rule is a pre-filled sentence the user can edit, reword, or clear to skip
The page composes a suggestion from the item's topic and the chosen destination; whatever is in the
box on Save is what is stored.
**Why:** DM5 says rules are the user's corrections in their own words, and an auto-written rule is the
AI's words wearing the user's name. But an empty box on a phone means the loop almost never learns.
A suggestion the user can accept or overwrite keeps authorship while removing the typing.

### 2026-09-22 — Q3 Dismissing files nothing and creates no rule
The row becomes `dismissed`; no note is written.
**Why:** some queued items are scraps from an early split ("Right,", ", but") and filing them anywhere
just moves noise into the vault. This is a deliberate, recorded exception to R1's "every item is filed
or queued" — acceptable only because the capture is immutable (DM1), so the words still exist in full,
and because the dismissal itself is recorded rather than silent. (Considered and rejected: dismissing
to Inbox, which preserves the letter of R1 by filling the Inbox with noise the user then clears twice.)

### 2026-09-22 — Q4 A rule can be turned off; nothing is deleted
`active = false`, and `listActiveRules` stops returning it.
**Why:** not requested, added in review. Rules are read at the start of every organise run, so a rule
that turns out to be wrong would steer every future run with no way back — the one place in the design
where a single user action has unbounded forward reach. The `active` column already existed for this.

### 2026-09-22 — Q5 Creating a folder from a Quick Call stays unbuilt; the six areas remain fixed
**Why:** F1 promised that new folders arrive only through a Quick Call the user approves, and that path
is still not built. It needs a name *and* a description carrying the folder's grouping rule (DM2) —
real UI for something none of the twelve queued items requires. Recorded as a known gap so the promise
is not quietly forgotten; until it exists, anything that fits nowhere goes to Inbox.

---

# 2026-09-23 — Organiser quality backlog opened

### 2026-09-23 — O6 `docs/quality-backlog.md` holds the organiser-quality evidence, organised by root cause
Eleven observations from the human plus ten found by reading the 20-note vault, traced to **six root
causes** rather than listed as symptoms. Nothing in it is scheduled; it is what B7 banked, now with real
evidence behind it.
**The six:** RC1 a note is a string, not a document with sections (all 20 notes contain zero headings);
RC2 append-only means the vault can only accrete, never tidy; RC3 append-vs-create depends on summaries
that are missing on five of twenty notes; RC4 no model of an item's type or time orientation ("I have a
meeting" vs "I had"); RC5 Quick Calls offer options with no ranking, no reasoning and no surrounding
context; RC6 the rule suggestion is templated from the item's label.
**Why it is recorded this way:** most of the eleven symptoms are three or four problems wearing
different clothes. Fixing RC1 alone addresses five of them, and fixing them symptom-by-symptom would
mean eleven prompt patches that each move the failure somewhere else.

### 2026-09-23 — O7 The worst thing in the vault is two notes titled `things to do` in the same folder
Both created without summaries, so the second run could not see the first (RC3). Tasks now also live in
two places: `tasks/personal to-dos` and two `personal/things to do` notes, because F3 changed the
folder descriptions but **nothing re-files existing notes** — a description change only affects new
content, so the vault keeps a permanent record of every past policy.
**Why it matters more than it looks:** duplicate titles break the rule the user is building their mental
map on — one topic, one home. Predictability beats accuracy: a consistently second-best folder is
forgivable, two identical titles are not.

### 2026-09-23 — O8 The nonsense rule suggestion has a specific cause: the template reads the item's label
`unassigned goes in Mynd · user involvement in organization.` — "unassigned" is the label **code**
assigns to residual text under P7, not a topic the model chose. The template `<topic> goes in <folder> ·
<note>` therefore produces a grammatical, worthless rule; saved as-is it would teach the organiser to
file every unplaced fragment into one Mynd note.
**Fix direction:** suggest no rule when the topic is `unassigned` or the reason is `not_placed`, and
phrase the suggestion from the item's content and the reason it was queued rather than from its label.

### 2026-09-23 — V2-2 Templates and progress meters (from H5)
A recurring plan — a gym programme, say — becomes a daily tickable checklist with a progress meter, and
organisation templates become shareable. Post-v1, alongside V2-1's lint and digest.

### 2026-09-23 — O9 A rule outranks a folder description, so a mis-suggested rule beats the architecture
The route prompt says "Apply the user's rules verbatim; they override these organization defaults."
Two live rules already exploit that: `book dentist goes in Personal · things to do.` contradicts F3
(tasks belong in Tasks) and points at one of the two duplicate `things to do` notes from O7, so a
single correction has permanently entrenched the structural fault the backlog calls A2.
**Second problem, same template:** suggestions are hyper-specific — `meeting with dingbra goes in Work ·
meeting with Dingbra.` fires only for that exact topic label. It teaches a fact, not a pattern, so the
loop learns slowly and the rules list grows one narrow line at a time.
**Fix direction (quality pass, with RC6):** a suggested rule should describe a *kind* of item rather
than one label; and where a rule contradicts a folder's description, the user should be told at
suggestion time rather than discovering it months later. Whether rules should still win that contest is
a design question — they probably should, since they are the user's explicit correction, but it must be
a visible choice rather than a silent one.

---

# 2026-09-28 — Turning outward: the five, the look, and instant capture

### 2026-09-28 — GTM1 Slice 7 is the UI and instant capture; the grader moves to slice 9
**Why:** the organiser's structure problems (RC1, RC7) are the most important thing wrong with the
product, and they are still being done last. They have been tuned against Sahil's own 20-note vault
twice; a third pass would fix what bothers one person and then be re-broken by five. Slices 7 and 8 are
what make a handout possible, and the five people's misfiles are what aims the quality pass. The grader
measures a product with one user, so it waits too. Ask is judged good (2026-09-28) and is not touched.

### 2026-09-28 — GTM2 A floating capture button stays unbuilt; `start_url` does most of its job
**Why:** the Wispr Flow feeling is "press one thing and talk". Two facts narrow it: Mynd records no
audio (capture is a textarea, dictation is the keyboard's mic), so what is being made instant is
reaching a focused field; and a true floating overlay needs a native app with an overlay permission on
Android and is forbidden outright to third-party apps on iPhone — a second codebase for one platform.
Instead: `start_url` moves from `/` to `/capture` (one line, the largest friction cut in the app),
manifest `shortcuts`, manifest `share_target` so any Android app can share text into Mynd, and a device
gesture Sahil configures with no code. Revisit the native widget when there is evidence people capture
often enough to want it. `AGENTS.md`'s deferral stands.

### 2026-09-28 — GTM3 `share_target` is an Android advantage, not a consolation
**Why:** Android's share sheet can target an installed PWA; iPhone has no equivalent. So sharing text
from any app into Mynd is a capture path the iPhone version of this product could not have. It seeds the
draft only when the draft is empty (the CAP2 instinct — never lose the user's text) and strips its query
params so a reload cannot re-seed.

### 2026-09-28 — GTM4 Both themes, following the system; `docs/design-system.md` is the source of truth
**Why:** Sahil's call, over a single dark theme. It roughly doubles the visual decisions and every
screen must be reviewed twice, which is the cost; the gain is that the app respects the phone's setting,
which is what a professional tool does. The design doc exists so the values are decided once and Codex
implements rather than invents — in particular the accent is *lighter* in dark mode, because the
light-mode purple fails contrast on near-black and that is the usual way a two-theme app ends up broken
in one of them. The bar is written down deliberately: a stranger glancing over your shoulder asks what
it is, and a person handed the link does not close it in ten seconds. Not "beautiful", and not a
redesign every quarter.

### 2026-09-28 — GTM5 The screen is the distribution loop; nothing shareable gets built yet
**Why:** the three-part frame (repeatable painful problem, a reason to return, a distribution loop) is
right, and the honest answer on the third part is that a private thought vault has no viral loop.
Someone asking "what is that?" over your shoulder is not a growth hack here — it is the actual channel,
and it is bought entirely with the UI pass. That is the commercial case for slice 7. Sharing note
content is the wrong instinct for a private vault; shareable *structure* (H5/V2-2) and a shareable cited
Ask answer are the two real candidates, both post-v1. Invite codes come with accounts in slice 8, where
they are nearly free.

### 2026-09-28 — GTM6 The return mechanic is the Quick Calls ritual, not a streak (assumption)
**Why:** a capture streak rewards volume over value, and the day it breaks is the day someone stops —
the opposite of what five trial users need. The Quick Calls queue already exists and is finite and
completable, which is what makes a task openable; reframed as "3 decisions · about 40 seconds" it is a
daily ritual rather than a debt. Plus a "since you last looked" line, because visible accretion rewards
the vault growing instead of the user performing. Both cost zero model calls. The weekly digest (V2-1)
is the stronger long-term hook and waits until people are actually using the app.
**Status:** recorded as an assumption — Sahil did not answer this fork and can overturn it in one line.

### 2026-09-28 — GTM7 The first five come from solo founders and builders (assumption)
**Why:** not a repositioning — only who gets recruited, so five people's feedback points one direction
instead of five. Solo founders think out loud all day, already live in voice memos, are reachable by
Sahil because he is one, and talk publicly. The sharper fit is arguably ADHD / executive-function, where
"keeping a system up is the thing I cannot do" is exactly what auto-filing removes; it is a harder
community to enter honestly from outside and misfiling costs more there. Recorded in
`docs/first-five.md` with the selection criteria and the one-at-a-time handout rule.
**Status:** assumption, unanswered fork, overturnable in one line.

### 2026-09-28 — GTM8 Two blockers found in the code that were not on the human's list
**Why it matters:** both are first-session killers and both are invisible from the outside.
`lib/db/seed.ts` seeds *Sahil's* six areas (including `mynd`, a project folder nobody else has) and the
organiser is forbidden to create folders (F1) — so a new user whose folders do not fit has everything
land in Inbox forever. And the cron runs only 07:00 and 19:00 UTC, so a new user dumps four thoughts and
watches nothing happen for up to twelve hours on the one day their attention is highest. Both are slice
8 (S8-2, S8-3). The second one also means the onboarding call has no payoff moment, which would waste
slice 7's UI work on a screen showing an empty vault.

### 2026-09-28 — GTM9 Sign-in mechanism is an open fork, to settle before slice 8 code
**Why:** a per-user pasted token needs no email infrastructure and keeps slice 8 small; a magic link is
what a normal person expects. For five hand-held users the token is probably enough, but it is a decision
about how the first impression feels, so it is Sahil's and it comes before any code. Recorded unresolved
in `docs/slice-8-spec.md`.

# 2026-09-30 — Scope freeze: readable notes, then one watched user

### 2026-09-30 — GTM10 Scope freeze until one real person has been watched using Mynd
The next phase is two steps and nothing else: slice 7 (readable notes, `docs/slice-7-spec.md`), then a
20-minute session watching one heavy capturer who is not a developer dump three thoughts and ask one
question, with Sahil saying nothing. Parked until after that session: a PARA/Zettelkasten/CODE prompt
overhaul, multi-platform and desktop editing, share-links and reading link content, switchable
organisation structures, niche research, the book list. The earlier slice 7 (instant capture + design
pass) and `docs/design-system.md` are superseded; the plain white screens are the baseline.
**Why:** after all five paths went live, the pull was toward research and scope — which feels like
progress and postpones the moment someone might shrug. Every parked item is a guess that one session
turns into evidence. Readable notes are the single exception because ugly notes would make a user leave
for the wrong reason and hide whether the core (auto-organise + Ask) lands. Research read and banked
(BASB/PARA, Meta's organisational second brain, A Pragmatic Mind, Obsibrain, Karpathy's LLM wiki):
nothing in it changes the next action.
**Rejected:** a v0.5 programme (structure spine, eval set, bounded folder creation, share target) —
right direction, wrong time; it is re-cut from the session's evidence.

### 2026-09-30 — RN1 The organiser may insert into a section; it may never rewrite (amends D1, UI2)
Stage 2 targets `note + section`; Stage 3 inserts the block at the end of that `##` section or creates
the heading. Code asserts that removing the inserted block reproduces the previous body byte for byte;
if not, the run writes nothing. Quick Call resolution keeps its end-append.
**Why:** append-at-end cannot produce a note with more than one section without repeating headings, and
zero of twenty notes have a heading (RC1). Insertion keeps the property D1 was protecting — no existing
byte is ever altered or removed — and keeps it in code, not on the model's honour.
**Rejected:** keep append-only (repeated headings over time); let the organiser rewrite notes (that is
the v2 tidy pass, RC2, and must be a proposal the user approves).

### 2026-09-30 — RN2 No note is created without a summary
A new note with an empty summary fails the plan, as an unverified number does. The note page shows the
summary under the title.
**Why:** five of twenty notes have no summary, and a note without one is nearly invisible to the next
routing decision — the direct cause of the two `things to do` notes (A1, RC3).

### 2026-09-30 — GTM11 Test users: heavy capturers who do not tinker with note tools
People who already capture constantly — voice memos, notes to self, a graveyard of half-used apps —
and are thoughtful enough to say what they want. Not developers, not PKM power users.
**Why:** developers and PKM users critique the stack and the folder schema instead of reporting whether
it is useful. This supersedes GTM7's "solo founders" assumption for the first session. A formal niche
is chosen from evidence, not research.

### 2026-09-30 — GTM12 Each tester gets their own deployment, seeded with folders Sahil writes for them
A separate Railway web service, Postgres and cron per tester, same repo, own `SECRET_TOKEN` and spend
caps. `SEED_FOLDERS_FILE` names a JSON file of that tester's folders (slice 7, R6); Inbox and Journal
are always added. The folders come from a five-minute concierge chat: what are you working on, what do
you look after, what do you save.
**Why:** complete isolation with no multi-user code — a scoping bug cannot show one tester another's
notes, because there is nothing to scope. The folder set *is* the organiser's model of the user (the
descriptions carry the grouping rules), so a tester seeded with Sahil's folders would test the wrong
thing. Writing them by hand is onboarding done by a person first, and how testers describe their own
lives is the evidence the organiser rebuild needs.
**Rejected:** real accounts first (slice 8 — right long term, largest change yet, and it would sit in
front of the first session); a generic starter set (fits nobody, more lands in Inbox); an in-app
onboarding screen (new code and model work before any signal). Cost is roughly $5–10/month per tester.

### 2026-09-30 — GTM13 Never delete, always archive (principle; not built yet)
Nothing the user owns — capture, note, folder — is ever deleted by the system or offered as a delete;
it is archived: hidden from browsing, still reachable, reversible. Captures already cannot be deleted.
**Why:** both BASB and A Pragmatic Mind converge on it — archiving removes the pressure to decide, and
it is the same instinct as "nothing is lost". An `archived` state for notes and folders is built when
tidying or user cleanup is built, not before.

### 2026-10-10 — B16 Slice 7 (readable notes) verified on the real vault
Captured on the phone, previewed with `organize --dry`, applied the exact run file, viewed locally at
phone width. Sahil: "it's organized, it's structured, and we can edit it. It looks fine." Notes now
carry `##` sections, nested detail and summaries; home shows "Last organised … ago". R6 (per-tester
seeding) is covered by its offline checks and is exercised for real at the first tester's setup.

### 2026-10-10 — GTM14 Fix first, then the tester (loosens GTM10, deliberately)
Order: (1) Sahil lists the mistakes he has seen; each is mapped to a root cause and marked *fix before
the tester* or *let the tester confirm*; only the first kind becomes slice 7.1. (2) The to-do view
(TD1). (3) A slight UI pass, one screen at a time. (4) The watched session (`first-five.md` §0).
**Why:** a mistake that makes a stranger think the product is broken wastes the one session on
something already known. The guard against this becoming another scope expansion: each step is
small, written down, and closes before the next opens; "fix before" means *would look broken to a
stranger*, not *could be better*.

### 2026-10-10 — TD1 A to-do view, code-only first
Home shows `To do (N)` under the folders; one tap opens every unticked `- [ ]` line from every note,
grouped by note, and ticking one there ticks it in its note through the existing save path and its
conflict check. No model call, no schema change, nothing invented.
**Why:** it comes from Sahil's own daily use — he wants his to-dos compiled instead of hunting through
notes. The code-only version costs nothing and cannot invent a task; it also measures how reliably the
organiser turns tasks into checkboxes.
**Deferred:** an AI daily digest ("today you need to…") with time estimates — needs scheduled model
calls and estimates the model would be guessing (the never-invent rule). Built once the list proves it
gets opened daily. **Rejected:** its own tab (another top-level place to learn).

# 2026-10-10 — The organiser fragments: diagnosis from Sahil's real use

### 2026-10-10 — B17 What fragmentation looks like in the live vault
Six Andrew Huberman podcast captures (chapters 1–7, 2026-09-30 → 10-01) landed in **eight Personal
notes titled by subject** ("Cortisol optimization…", "Breathing techniques…", "yoga mudra and sleep
techniques"…). Their chapter headings became empty Quick Calls. One pasted throttling explainer became
ten Quick Calls. "Maybe book tickets to Manchester…" was split from the tasks it qualifies. **8 of 16
open Quick Calls were leftover fragments**, not real questions. Saved rules include
"cable mentions and context goes in Mynd · note formatting and organization" (active, wrong).
Root causes RC8–RC10 are added to `docs/quality-backlog.md`.

### 2026-10-10 — OG1 A Learning folder (PARA's Resources) joins the default set
"Notes from podcasts, books, courses, videos, articles and technical explainers; one note per source,
a section per chapter or subtopic." Added to `SEED_FOLDERS` and to Sahil's vault.
**Why:** a podcast or an explainer fit none of Tasks/Mynd/Work/Personal/Journal/Inbox, so Huberman was
scattered across Personal and all of throttling became "unsure". **Rejected:** organiser-created
folders ("Podcast notes / Andrew Huberman") — the larger change, decided after the tester; keeping
sources in Personal (the dumping-ground problem, A8).

### 2026-10-10 — OG2 A named source or a structured document is one item and one note
Stage 1 keeps a capture that names its source (podcast, book, course, video, talk) or is one
structured document as a single item labelled by the source. Stage 2 files one note per source, titled
by it, with one `##` section per chapter in the user's own words; later chapters join that note.
**Why:** the splitter was told "a topic is what one note would be about" and so read *cortisol* and
*breathing* as two topics. The user had already named the organising principle — "Chapter 3 of andrew
huberman". Sections (RN1) make one note per source workable.

### 2026-10-10 — OG3 Leftover text always joins a neighbour; the model is not asked about fragments
When the model fails to claim a span lying between two different items, code gives it to the next item
if it looks like a heading (ends with `:`, `#`, or a bold-only line), otherwise to the previous item.
`unassigned` survives only for a capture with no model items at all.
**Why:** the coverage guarantee (nothing lost) was rescuing fragments as standalone Quick Calls, which
read as broken. Deterministic adjacency keeps every character, exact and in some item, and removes the
orphans. This is code deciding ownership of text the model dropped — not the model deciding content.

### 2026-10-10 — OG4 "Unsure" means genuinely two plausible homes, not "I had to infer"
Replaces the route rule "a connection you had to infer is unsure". Deliberation about a task stays with
the task as nested detail.
**Why:** the old bar sent obvious placements to the user; Quick Calls should be rare and real.

### 2026-10-10 — OG5 Quick Calls carry a content subject; rules are written from it
Stage 2 writes a 4–10 word `subject` for each unsure placement; the suggested rule is
"<subject> go in <destination>", never offered for fragments. Options read `New note: …` or
`Add to: …`.
**Why:** the template built rules from the split label ("mynd product ideas goes in Mynd · market
research and business model"), which is vague, and saved rules outrank folder descriptions (O9) — a
vague rule actively misroutes. Writing the subject costs nothing: it is the same call.

### 2026-10-10 — OG6 More freedom to *rewrite* is not the fix; the tidy pass is the Karpathy direction
Sahil asked whether Mynd needs Karpathy-wiki-style freedom. None of B17's failures came from being
unable to reword — new text may already be rephrased. They came from slicing too finely, no concept of
a source, no folder for learning, and a low bar for asking. Rewriting existing notes stays forbidden
(D1/RN1); the Karpathy step is the tidy pass (RC2): the AI *proposes* merges and restructures, the user
approves. Scheduled after the tester.

### 2026-10-10 — B18 Cleanup of Sahil's vault
The 8 orphan Quick Calls were dismissed through `resolveQuickCall` (status `dismissed`; captures
untouched). A single "Andrew Huberman podcast" note, compiled verbatim from the seven captures with a
section per chapter, replaces the eight scattered notes once Learning exists; the old notes stay until
archive exists (GTM13). The throttling captures get the same treatment after 7.1 ships.

### 2026-10-10 — B19 Slice 7.1 round 1 replayed on real captures: fragmentation fixed, content dropped
Huberman: one note in Learning, chapter sections, 0 Quick Calls (was 8 notes + orphan cards).
Throttling: one note, both documents intact (was 10 Quick Calls). But a multi-chapter capture written
as one placement kept only its first chapter — text silently missing from the note. Cost of both
replays: $0.067.

### 2026-10-10 — OG7 Code guarantees the written note still contains the item (dropped-content guard)
If a sure placement's markdown fails to represent any sentence of its item (≥70% of its 3+-letter
words, or already present in the target note), code writes the item verbatim instead.
**Why:** "nothing is lost" was guaranteed at the *item* level only — every item reached a note — while
the note *text* was on the model's honour. Larger items (OG2) made dropping likely, and B19 caught it.
Falling back to verbatim keeps filing automatic and loses nothing; it is a heuristic threshold, but a
deterministic one, and its count is reported every run.

### 2026-10-10 — OG2 amended: a source splits at the user's chapter headings, all items share its label
**Why:** one item per whole source cannot be written into one section per chapter. Splitting at the
user's own headings (never by subject) keeps the source as the theme and gives each chapter its section.

### 2026-10-10 — OG7 amended: the guard catches blocks and large shares, not filler
Fallback to verbatim when an item's word coverage (title + section + markdown) is under 60%, or 3+
consecutive sentences are unrepresented. **Why:** the per-sentence rule fired on 13 of 14 replayed
placements — on headings moved into `section` and on filler the house style is meant to remove — which
turned every note back into raw text. Tested against all three saved replays before writing it down.
**Accepted cost:** a single meaningful sentence can now be dropped without a fallback; the prompt still
requires keeping qualifiers, and slice 9's grader is where that gets measured.

### 2026-10-11 — B20 Slice 7.1 merged; Sahil's vault cleaned up
Final replays on 396d42e: Huberman — one Learning note, every chapter present, 0 content fallbacks;
throttling — one note, both documents; Ayush — a Tasks checkbox with the Manchester deliberation
nested; 1 fallback across the other four captures. Merged to `main` (deploys); live migration confirmed
`organize_runs.content_fallbacks` and `quick_calls.subject`. Created in Learning, linked to their
captures: "Andrew Huberman podcast" (compiled verbatim, a section per chapter) and "Throttling" (the
guard-checked replay text). The 7 throttling Quick Calls were dismissed; the Manchester one stays open
for Sahil. The 8 scattered Huberman notes in Personal remain until archive exists (GTM13).

### 2026-10-11 — OG8 (next) Number words verify their digits
The replay queued "Chapter two: HRV and Breathing" as `added_detail` because the model wrote
"Chapter 2" and the no-new-numbers check (P24) found no "2" in the source. Dictation produces number
words constantly, so this will recur. Fix: `lib/organizer/numbers.ts` treats one–twenty (and
first–tenth) in the source as verifying their digits. Deterministic, still never accepts a number the
user did not say. Small; goes in the next slice.

### 2026-12-16 — P1 Re-plan: a beta for 100–300 people; the GTM10 freeze is lifted
The watched tester (GTM10) never happened and work stalled for two months. Sahil re-grilled the
product and chose to build toward a beta instead. Plan: `docs/beta-spec.md`. Process is cut to a
one-page spec plus CI until there are five users; postponed ideas live in `docs/future-ideas.md`.

### 2026-12-16 — P2 Positioning: the memory layer after capture
The pitch is what happens after capture: "say it once, it comes back when it matters". Front of the
product is Today (resurfacing and meeting prep), not the recorder. First segment: creators. **Why:**
every interviewee's pain was never going back to notes; the satisfied ones get things handed back.

### 2026-12-16 — P3 Meeting recording in the app, phone in pocket; no meeting bot
Thought / Meeting switch on the capture sheet, live transcript, type while it listens. Speaker names
from calendar attendees plus one tap; with no event, ask who and what it was about. No voice
fingerprints (biometric under UK GDPR).

### 2026-12-16 — P4 Android first, as a native app; laptop stays the web app
Sahil uses a OnePlus Android phone and a Windows laptop. Recording with the screen off needs a native
foreground service, so the phone app is Expo / React Native (iPhone later from the same code). The
existing Next.js app serves the laptop. TestFlight and Sign in with Apple wait for an iPhone.

### 2026-12-16 — P5 Google Calendar first, propose-then-approve
Read for meeting prep; write only as a proposal the user approves. Follow-ups only for what was not
said (who, email, invite, time).

### 2026-12-16 — P6 Sign in with Google (settles GTM9)
Replaces the pasted per-user token. Apple sign-in arrives with the iPhone app.

### 2026-12-16 — P7 Notes are rich and editable; the original never changes
Headings, bold, italic, underline, lists, highlight colours, five writing styles, Copy at the top,
"In short" only on long notes, source and linked items at the bottom. Default storage: Markdown plus a
small set of marks and a per-note style (open in the spec).

### 2026-12-16 — P8 YouTube links shared into Mynd are in the beta
Via Android's Share menu, with title and thumbnail. Other links, screenshots, Apple Notes import and the
Claude / ChatGPT connector are post-beta.

### 2026-12-16 — P9 Look A and logo E
Look A: ink #17161C, violet #5B3FC4, green #1F7A4D on #F6F5F2; refresh later. Logo E: the white ring
holding a gold dot is the app icon, "my·nd" with a gold dot is the name. Supersedes the "plain white"
baseline in GTM10.

### 2026-12-16 — P10 Free beta; test willingness to pay at £5–8/month around week 4

### 2026-12-16 — P11 Beta growth: waitlist, outreach list, faceless build-in-public
Landing page with waitlist goes up once Android capture works. Posts show the product, not Sahil.

### 2026-12-16 — P12 Repaired the lockfile and the spend-guard test fixture
`npm ci` failed (lockfile out of sync) and `lib/model/model.test.ts` used the pre-OG split schema. Both
fixed; every offline check passes.

### 2026-12-17 — P13 Staging before B0: a second Railway environment, its own database
Railway environment `staging`, duplicated from production, with a new empty Postgres, its own
`SECRET_TOKEN`, `APP_ENV=staging` and lower caps (`DAILY_CALL_CAP` 100, `MAX_CALLS_PER_RUN` 20). It
deploys from a `staging` branch; `main` still deploys production. With `APP_ENV=staging` the app shows a
STAGING bar and installs as "Mynd staging"; `db:migrate`/`db:seed` print the target host first.
**Why:** B1 changes every table and production is Sahil's real vault; a slice merges to `main` only
after its "done when" passes on staging. Runbook: `docs/staging.md`.

### 2026-12-17 — OG8 implemented: number words one–twenty and first–tenth verify their digits
`lib/organizer/numbers.ts` adds the fixed word list to the digits a source "said". Compound words
("twenty one") deliberately do not verify 21; a misread queues a Quick Call, which is the safe side.
Five offline cases in `organize:check`, including the "Chapter two" replay that prompted it.

### 2026-12-17 — B0 Ask reads like a short note
The answer prompt asks for brief Markdown with each reference in brackets straight after the sentence
it supports. Code keeps the guarantee: `checkAnswer` counts inline markers as citations, keeps only
references issued for that ask and strips any other marker from the stored text, so every chip on screen
opens a real note or capture (`lib/ask/inline-citations.ts`). The Ask screen renders the answer as
Markdown with a small numbered chip per marker and the numbered sources once underneath (older answers just list them), and no longer
shows the cost; cost is still recorded in `asks` and `model_calls`.

### 2026-12-17 — B9 Landing page and waitlist at `/join`
A static public page: one promise ("Say it once. It comes back when it matters."), the capture, receipt
and Today phone screens rebuilt in HTML/CSS, Look A and logo E, an email box. Fonts are self-hosted by
`next/font` at build, so the page makes no third-party request and loads no tracking script. The vault
navigation is hidden on `/join` (`components/AppChrome.tsx`); every vault screen keeps its token gate.
**What code guarantees:** `/api/waitlist` is the only unauthenticated write and is write-only (POST,
`INSERT … ON CONFLICT (email) DO NOTHING`, nothing read back). Every success looks the same (new,
repeat, bot trap), so it can't reveal who signed up; no reply or log contains an address. Emails are
validated in code and stored trimmed and lower-cased, and the table's CHECK refuses anything else.
Rate limit in memory: 5 tries per address per 10 minutes (invalid ones count) and 300 in all per 10
minutes; the address is X-Real-IP, else the last X-Forwarded-For entry, which a client can't choose.
`?ref=<slug>` is stored as `source` so outreach batches can be told apart. `npm run waitlist:check`
(11 cases, in CI) covers all of this and that `/join` imports nothing from the vault, database or auth.
The `waitlist` table belongs to no owner: it exists before accounts (B1 does not scope it).
Wordmark dot on the light page is the deeper gold #E0A100 from the logo sheet; #FFD166 is for the icon.
### 2026-12-17 — P14 Working rules for the beta build
Sahil, in the build session: no laptop commands; Claude merges each finished slice into `staging` once
it passes on the staging URL; nothing is pushed to `main` until Sahil's final walk-through; Claude asks
only for credentials or phone-only tests. Whatever cannot be checked from the cloud goes on the final
walk-through list in STATE.md. Staging migrates itself on start (`scripts/migrate-on-start.ts`, only
when `APP_ENV=staging`); production migrations stay a deliberate step (E3).

### 2026-12-17 — B1 Accounts: Sign in with Google, every query scoped to its owner
- **Scope is fail-closed, not remembered.** Each request runs inside `withOwner(user)`; every function
  in `lib/db/` reads the owner from that scope and throws if there is none. `owner-scope:check` fails CI
  if any SQL on a user-owned table in `lib/db/` omits `owner_id` (one documented exception: the
  service-wide daily call count). The database also refuses a note in another owner's folder
  (composite foreign key), and provenance links check both ends are the owner's.
- **Migration:** a `users` row marked `legacy_owner` owns every existing row; owner columns become
  NOT NULL; folder slugs are unique per owner. Idempotent, tested twice on a copy of the old schema.
- **Sessions:** 32 random bytes, stored only as a SHA-256 hash, 90 days, revoked (never deleted) on
  sign-out. Screens send `Authorization: Bearer`; the old `SECRET_TOKEN` header still works and the
  original token still opens the original vault (the Android build uses it). If an Authorization
  header is present it alone decides.
- **Google:** server-side code flow, `openid email profile` only (calendar asked later, B7), state in an
  httpOnly cookie, ID-token claims checked (issuer, audience, expiry, verified email). The session comes
  back in the URL fragment, which no server or log sees; `/signed-in` stores it and wipes it.
- **Who gets the original vault:** only the Google account named in `OWNER_EMAIL`, once. Unset, nobody.
- **Sign-ups:** open on staging; closed elsewhere unless `SIGNUPS_OPEN=true` (production stays closed
  until Sahil decides — B9's waitlist is the way in).
- **New accounts (S8-2) get a starter set:** Ideas, Tasks, Work, Personal, Learning, Journal, Inbox,
  in the same transaction as the account. Chosen over the three-questions signup to keep B1 small;
  overturnable in one line (`STARTER_FOLDERS`).
- **Spend:** a per-user daily cap (`USER_DAILY_CALL_CAP`, default 100 in code) on top of the service-wide
  one, so one account cannot spend everyone's day.
- **Organiser (S8-1):** the cron runs every user in turn, each in its own scope, run and transaction;
  one user's failure is logged and the loop goes on. Checked on a real Postgres.
- **Staging only:** `POST /api/dev/test-user` (legacy owner only) makes a throwaway account, so isolation
  is checked over HTTP without a second Google account. 404 anywhere else.
- **CI** now also runs the database checks (smoke, isolation, organiser) against a throwaway Postgres
  service — never a Railway database.

### 2026-12-18 — B3 The receipt
- **What is recorded:** one `capture_items` row per item a capture was split into, written in the
  organise run's own transaction: the note and section it went to and the exact block written, or the
  Quick Call it waits as. A failed run leaves none (checked). Filing a Quick Call by hand updates the row.
  Captures filed before B3 have no rows; their receipt lists the notes they reached (from note_sources).
- **Where it shows:** Captures → "See where it went →" on every filed capture opens `/captures/<id>`:
  "You said N things. Here's where each one went.", one chip per item, in the order said, "Every word you
  said is kept" (the capture, whole), and "Something went to the wrong place". Chosen over showing it in
  the capture sheet because filing happens later, in the cron; B6's Today will point at new receipts.
- **Moving, two taps:** tap the chip, tap the note it belongs in (or "+ New note in <folder>", titled
  from the item's first words). One transaction: the block is appended to the new place first, then taken
  out of the old note only if that exact block is there exactly once, on whole lines; every other byte of
  the old note is kept and checked. If the person edited it since (or the words appear twice), the old
  note is left as it is and the screen says so: nothing is ever lost. This is a person's edit, so it does
  not break "the organiser only appends". Both notes are locked in id order; a move bumps `updated_at`,
  so an open editor sees a conflict rather than overwriting it (UI3).
- **Not in B3:** moving a waiting item (that is what Quick Calls is for; tapping it opens Quick Calls),
  and teaching a rule from a move (the Quick Calls rule path stays the one way to make a rule).

### 2026-12-17 — B2-1 Transcription is Deepgram (Nova-3), behind `lib/transcribe/`
Chosen by the planning session for B2 (settles the beta-spec "open" item without the two-provider
bake-off; revisit if meeting quality disappoints). Only `lib/transcribe/deepgram.ts` talks to the
provider; the key is a server env var (`DEEPGRAM_API_KEY`) and never reaches the phone.

### 2026-12-17 — B2-2 The recording is the source of truth; the live transcript is only a preview
The phone records to a WAV file in its own foreground service. "Done, file it" uploads the whole file
to `POST /api/capture/audio`, which transcribes it (speakers for meetings) and files one capture. The
live text on the sheet can drop with the signal in a pocket and nothing is lost. **Why:** "a 30-minute
meeting arrives whole" must be a guarantee of code, not of a network connection.

### 2026-12-17 — B2-3 Live preview runs through a WebSocket relay in the web app
Phone → `wss://…/api/transcribe/live` → Deepgram. Next's route handlers cannot hold a WebSocket, so
`npm start` now runs `server.ts`: Next plus the relay on one port. **Why not temporary provider
tokens:** the key cannot mint them (insufficient scope), and a token could not cap a stream's length
anyway; the relay counts bytes and cuts the stream at its allowance.

### 2026-12-17 — B2-4 Transcription spend guard: seconds, reserved before the call, fail closed
`TRANSCRIBE_MAX_SECONDS_PER_CAPTURE` (staging: 5400) and `TRANSCRIBE_DAILY_SECONDS_CAP` (staging:
14400), both required. Seconds are reserved in `transcribe_calls` under an advisory lock before any
provider request (a file: its WAV length, read by the server; a stream: its whole allowance) and
lowered to what was used afterwards; a refused request (4xx/5xx) gives its seconds back, a timeout does
not. The daily cap is for the whole deployment (one bill); rows record the owner.

### 2026-12-17 — B2-5 Recordings stay on the phone for now, never deleted
After a 201 the WAV moves to `recordings/filed/` on the phone; until then it is listed under "Waiting to
file" with a File it button. The server keeps the transcript, not the audio. **Open for B4/B5** (the
playable recording under a note): where audio lives on the server (Railway volume vs object storage) and
how long; that decides whether the phone can ever clear its copy.

### 2026-12-17 — B2-6 Capture text layout for recordings
Thought: the speech as paragraphs. Meeting: a first line "Meeting recording", then "Speaker 1: …" turns
(numbered only; names come from the user or the calendar in B5, never guessed). Anything typed while it
listened appears as "Typed: …" at the point in time it was typed. Pure code, `lib/transcribe/format.ts`.

### 2026-12-17 — B2-7 16 kHz mono WAV, not compressed
About 58 MB per 30 minutes. Chosen because it needs no encoder in the native code that cannot be
compiled in Claude's sessions (no Android SDK host), and it is what the provider reads best. If uploads
on mobile data prove slow, move the service to AAC (MediaCodec) — server side would need no change but
the format check in `lib/transcribe/wav.ts`.

### 2026-12-18 — B4 Notes you want to open
- **Storage (the spec's default):** notes stay Markdown, so the organiser and Ask keep reading plain
  text. Two marks are added: `++underline++` and `==highlight==` (`=={green}…==`, also blue and pink;
  yellow is the default). They only count with words hard against them, so `C++`, `i++`, `a == b`,
  code and unknown colours stay literal; raw HTML is still never rendered (`skipHtml`).
- **Writing styles:** Clean, Classic, Bold display, Typewriter, Handwritten, stored per note
  (`notes.style`, checked by the database). Changing it never bumps `updated_at`, so it cannot
  conflict with an open edit. Typewriter and Handwritten use Courier Prime and Caveat, self-hosted at
  build time by next/font (no request to Google when reading).
- **Editing:** still the Markdown text box, now with a toolbar (heading, bold, italic, underline,
  bullets, four highlights) that wraps the selected words, never the spaces round them; a second tap
  takes the format off. Chosen over a rich-text editor: one less dependency and the stored text stays
  exactly what the person sees in the box. Revisit if the phone test finds it fiddly.
- **Copy** (top of the note) puts the note on the clipboard twice: formatted (HTML) and plain text with
  no Markdown marks, to-dos as ☐/☑, so it pastes cleanly into mail, Docs or a chat.
- **"In short"** shows only on notes of 250 words or more.
- **At the bottom:** "Where this came from" (each source capture, linked to its receipt) and "Linked
  notes" (other notes the same captures fed). Meetings join this list in B5.
- **Not yet: playing the recording.** B2 transcribes the audio and the phone keeps it; the server stores
  no audio. Playback needs a place to keep recordings (a Railway volume, or a bucket such as R2/S3 with
  a key). On the walk-through list as a decision for Sahil.

### 2026-12-18 — B6 Today
- **Today is the home screen** (`/`); the Vault moved to `/vault` with its own tab (nav: Today, Vault,
  Ask, Capture, Captures). Back links that said "← Vault" go to `/vault`.
- **Due soon:** open to-dos whose own words name a day within two days ("today", "tonight",
  "tomorrow", a weekday, "Dec 20" / "20th of December"), overdue first; "next week" and to-dos with no
  day are never "due". Read on the device from the vault; no model. A written date beats a weekday.
- **From a while ago:** one note untouched for 14+ days, from Ideas when there are any, otherwise any
  folder; empty notes skipped. Picked by a hash of the device's local date, so it is the same all day
  and different tomorrow. This is the "something you'd forgotten" in B6's done-when.
- **Filed since yesterday:** the B3 receipt items of captures filed since the device's start of
  yesterday (at most a week back), each with where it went, linking to its receipt.
- **Before your 2pm call:** needs the calendar; arrives with B7.
- Test-only SQL for the beta checks lives in `lib/db/beta-check-support.ts` (AGENTS: all SQL in lib/db).

### 2026-12-18 — B5 Meetings
- **A meeting is a capture of kind `meeting`** (B2's meeting mode now stores that kind; pending
  "Meeting recording" captures from before are converted by the migration). Its text is never changed.
- **The organiser leaves meetings alone** (`getPendingForOrganize` excludes them), so "Speaker N"
  turns never reach a note unnamed. Ask still sees a waiting meeting.
- **Names come only from the person** ("Who was it with, and what was it about?"): one tap on a name
  used before (or "Me"), or typed. One line, ≤60 characters, no colon, only for speakers in the
  recording. Shown over the "Speaker N" turns at display time. Renaming clears an old summary.
  Calendar attendees as one-tap names arrive with B7.
- **Summary, decisions, to-dos:** one model call per meeting (job `meeting`, on `ANSWER_MODEL`, through
  `lib/model` with the spend guard and per-user cap). Code keeps a decision or to-do only if its quote
  is word for word in one turn of the transcript (case and punctuation aside), and keeps "who" only if
  it is a name the person gave.
- **Filing:** the person picks a folder; one transaction writes a note ("<about> · <date>": summary,
  Decisions, To-dos as tickable boxes), links it to the meeting, writes a receipt row per decision and
  to-do (B3), and marks the capture filed. Once.
- **Where:** `/meetings` (linked from the Vault and from each meeting capture), Today shows meetings
  waiting for names, and a note's "Where this came from" names the meeting.
- **Not yet:** the recording itself (storage decision, see B4), and calendar names (B7).

### 2026-12-18 — B7 Google Calendar
- **Asked for separately, through the one registered callback.** Sign-in stays `openid email profile`.
  "Connect Google Calendar" asks for `calendar.events` only (events, nothing about the calendars), with
  offline access. The consent comes back to `/api/auth/google/callback`, recognised by its own cookie.
- **Bound to the account twice.** `/api/calendar/connect` (signed in) stores a one-use, ten-minute
  request (`oauth_requests`, state hashed) and sets an httpOnly cookie in that browser; the callback
  needs both. The Google account that grants access must be the one signed in to Mynd (same `sub`), so
  someone else's calendar can never land in a vault. Accounts on the old token only (not signed in with
  Google) are asked to sign in with Google first. Reversible: a work calendar on another Google account
  would need this relaxed.
- **The refresh token is stored only sealed** (AES-256-GCM). The key is `CALENDAR_TOKEN_KEY` if set,
  else derived by HKDF from `GOOGLE_CLIENT_SECRET`, which the server holds and the database never sees.
  Rotating either means people reconnect: an unreadable token, or Google saying the grant is gone,
  marks the connection revoked and the screen asks to connect again. Disconnect sets `revoked_at`
  (nothing deleted) and links to the Google account page to remove access there too.
- **The calendar is never written without an approval tap.** "Book a call with Priya Thursday at 3"
  is one model call (job `calendar`, on `ANSWER_MODEL`, through `lib/model`) that proposes; code keeps a
  date only from today to a year ahead, a time only if it came back whole, a person only if named in
  the words, an email only if spelled out in them, invites only to someone with an email. At most one
  follow-up question, asked only when something is missing; the answer is read once and a second
  question is never asked. The person can change anything on the proposal. Only the Approve route
  writes, and only `approveProposal` calls Google's insert (checked by `calendar-check`).
- **Approving twice makes one event.** The proposal is moved to `approving` before Google is called,
  and the event id is the proposal's uuid (valid base32hex), so a retry or a second tap gets Google's
  409 instead of a copy. A failed write puts the proposal back to approve again.
- **Times are wall-clock in the person's time zone** (`YYYY-MM-DDTHH:MM` plus the browser's IANA zone);
  Google gets both, so the server does no offset maths.
- **Meeting prep on Today:** from 30 minutes before a timed event, "Before your 2:30 call with Priya"
  with up to three notes naming the people or the subject (plain substring search, owner-scoped).
- **Meeting names (B5):** the people on the calendar event running when a meeting was recorded are
  offered as one-tap names after "Me". The person still picks; a calendar that can't be read offers none.

### 2026-12-18 — B8 Share a YouTube link into Mynd
- **Two ways in, one endpoint.** `POST /api/captures/link` takes what a share hands over (`title`,
  `text`, `url`). The web app is a share target (`share_target` in the manifest → `/share`), so once
  Mynd is installed from Chrome on Android it is in the Share menu, YouTube's included. The Expo app
  (`mobile/`, the B2 session's) can send the same request from an Android share intent; that wiring is
  left to that session.
- **YouTube only in the beta** (P8). The video id is read from the link by code (watch, youtu.be,
  Shorts, mobile, Music, live, embed; any other host is refused with a plain message). Title and channel
  come from YouTube's public oEmbed (no key); if it doesn't answer, the link is saved anyway as
  "YouTube video". The thumbnail is never stored: it is derived from the id
  (`i.ytimg.com/vi/<id>/hqdefault.jpg`), shown with no referrer.
- **Filed like a thought, but never split.** A capture of kind `link` is one item by construction (no
  split model call, no cost); the router still picks where it goes. Its text is "YouTube: <title>
  (<channel>)" and the link on its own line, plus any words the person added.
- **Links are never lost in filing (all captures).** If a written note drops or changes any link that
  was in the item, the original words are filed instead (`hasDroppedLink`, part of content coverage).
- **A bare YouTube link in a note shows its thumbnail** (NoteBody), as do captures and the receipt.
- **Shared once.** The same video shared again within ten minutes returns the first capture (a per-owner,
  per-link lock makes simultaneous shares wait for each other).

### 2026-12-18 — Staging organise cron: already there; hourly is optional
Sahil chose a staging cron (relayed by the planning session). One already runs in the staging
environment on production's schedule: its first run (2026-12-18 07:04 UTC, trigger `cron`, status ok,
9 captures, $0.028) filed staging's captures with the live models. `railway.cron.json` is there if
staging should run hourly while testing: setting it as that service's config file runs
`npm run organize:cron` hourly without inheriting the web service's start command, healthcheck or
migration from `railway.json`. Production's cron is untouched.

### 2026-12-18 — Staging redeploys only when the app changes
Three docs-only pushes to `staging` at 12:28–12:29 UTC redeployed the server, and the switch-over cut a
phone upload in flight ("No connection. Your recording is saved on this phone"). `railway.json` now
lists `watchPatterns` (the app's code, scripts, jobs, server and package files), so a commit touching
only `docs/`, `mobile/` or Markdown does not redeploy. While Sahil is testing on the phone, app changes
go to `staging` in one push, not several, and he is told before it happens.

### 2026-12-18 — OWNER_EMAIL claims the original vault even after an early sign-in
On staging, Sahil signed in with Google before `OWNER_EMAIL` was set, so his Google account got a new,
separate account while the phone app (old token) kept filing into the original vault. Now, while the
original vault is unclaimed, a sign-in by the `OWNER_EMAIL` Google account moves that Google identity
onto the original vault in one transaction; the separate account keeps its rows (no DELETE) but can't
be signed into again, and its sessions are revoked. Production benefits too: an early sign-in there
can't lock the owner out of their own vault. Checked in `isolation:check`.

### 2026-12-18 — B2-8 Android uploads use React Native's fetch
Expo SDK 58 installs `expo/fetch` as the global `fetch`; its FormData converter rejects React Native's
`{ uri, name, type }` file part, so every upload failed (and was shown as "No connection").
`EXPO_PUBLIC_USE_RN_FETCH=1` in `mobile/eas.json` keeps RN's native fetch, which streams the WAV from
disk instead of loading 58 MB into JS (checked: `expo/fetch` is absent from the bundle). Upload errors
now show the underlying reason.

### 2026-12-18 — B2-9 The Android app signs in with Google through B1's web flow
The app opens `/api/auth/google/start?app_challenge=C` in a browser tab; after Google, the callback
sends it to `mynd://signed-in#code=…` instead of `/signed-in`. The code is the new session token sealed
(AES-GCM, key derived from `GOOGLE_CLIENT_SECRET`) with C and a five-minute expiry; `POST
/api/auth/app/exchange` opens it only with the verifier, which never leaves the phone (the PKCE idea),
so another app catching the `mynd://` link gets nothing usable. Same Google client and redirect URI as
the web: no Google Cloud change. Who may sign up follows B1 (`signupsOpen`). The vault-token screen
stays as a hidden fallback (hold the logo for 1.5 s). A 401 returns the app to sign-in; recordings stay.
`app-sign-in:check` covers the code.

### 2026-12-18 — B2-10 One app on the phone: share links into the native app; sign-in made robust
- **Share menu:** the native app registers for Android's `SEND` `text/plain` (app.json `intentFilters`).
  A small native module (`MyndShare`, in `mobile/modules/mynd-recorder`) hands the shared text to JS
  once. The app posts it to B8's `POST /api/captures/link`, the path the website's `/share` uses, so
  it saves with the YouTube title and thumbnail. No server change. A share that arrives while signed
  out waits until sign-in. The installed website (PWA) is no longer needed on the phone.
- **Google sign-in on Android:** Expo's Android auth tab races "browser closed" against the incoming
  `mynd://signed-in` link. If the close wins, the result was treated as a silent cancel. The app now
  listens for the link itself and waits up to 2 s after the tab closes. The verifier is kept in
  SecureStore, so a link that cold-starts the app still completes sign-in. Failures now always show a
  message, including "closed before it finished".
- **Update (build 5):** build 4 still failed on the phone. Checked on staging by hand: the app cookie is
  set (Secure, HttpOnly, Lax, path /api/auth/google) and read back, and the callback answered 303 to
  mynd://. The likely remaining cause is Chrome's rule that a redirect to an app must start with a
  user tap. Google's last hop to the callback is script-driven, so the 303 was dropped and the tab was
  left stranded. The callback now serves a small "Back to Mynd" page for the app. It opens an Android
  `intent://…;package=app.mynd.android` link at once and has an "Open Mynd" button whose tap Chrome
  always honours. The result rides in the query (`mynd://signed-in?code=…`), because intent URLs use
  the fragment for themselves.

### 2026-12-19 — B2-11 One Mynd on the phone: the web vault inside the native app
Sahil's decision: one app. The Android app now shows the whole website (Today, Vault, Ask, Captures,
notes, meetings, calendar) in a WebView (`mobile/src/Vault.tsx`), with native capture on top.
- **Session handoff:** the site keeps its session in localStorage (`components/token.ts`). Before each
  page loads, the app writes its own session token there and marks the page (`window.MyndNative`), so
  there's no second sign-in. If the page reports it has no session, the app asks `/api/me`. Only a 401
  signs the app out; otherwise the session is handed over again.
- **Bridge (`components/native-app.ts`):** inside the app, the site's Capture opens the app's recorder
  (and `/capture` redirects to it). Sign out goes to the app, which signs out both the app and the
  page, and revokes the session. TokenGate shows no web sign-in.
- **Google pages never load in the WebView** (Google blocks OAuth there). Calendar connect started in
  the app returns a hop URL (`/api/auth/google/calendar-app`). The app opens it in a Custom Tab, where
  it sets the consent's browser binding (the calendar state cookie) plus `mynd_app_calendar`, then goes
  on to Google. The hop only forwards to Google's authorize endpoint with the same state. The callback
  answers with the tap-safe "Back to Mynd" page (`intent://calendar?result=…`, package
  `app.mynd.android`), and the app opens /calendar?result=… in the vault. Other sites open in the
  browser; same-origin links stay in the app.
- Android back goes back in the page's history. Pull down at the top to refresh (injected script; the
  WebView's own pull-to-refresh is iOS-only). A load failure shows "Can't reach Mynd" with Retry.
  Recordings waiting to file show as a banner over the vault. The share menu still works.

### 2026-12-19 — B10 One web app built to the mock-ups
Sahil (via the planning session): "the one web app, the final one, based on the mockups"; phone looks
like the phone boards, laptop like `Desktop.dc.html`; one application, same routes and data.
- **One stylesheet** (`app/mynd.css`, Look A tokens; Inter and Space Grotesk via next/font). The old
  per-page inline styles and NoteBody's styled-jsx are gone. Under 768px: bottom tabs Today · Spaces ·
  mic · Captures · Ask (README override: Meetings sit in Captures as All | Meetings). From 768px: a
  248px sidebar. Skeletons hold each card's space; motion is off under prefers-reduced-motion.
- **Capture is a sheet** (`CaptureSheet.tsx`) over any screen; Space opens it on the laptop. In the
  Android app it calls the native recorder (B2-11 bridge). In a browser it records 16 kHz mono WAV
  (`components/recorder.ts`) and posts to the existing `/api/capture/audio`, with typed notes
  timestamped; the text draft stays in localStorage until the server confirms (CAP2). If writing up
  fails, the recording stays on screen.
- **Spaces = folders, renamed in the UI only.** Colour comes from the stored colour, else a fixed map,
  else a hash. The only new data path: `PATCH /api/folders/{id}` changes name and/or colour (palette
  only), owner-scoped in SQL (`updateFolderLook`), anything else answers 400. `spaces:check` (offline +
  database) in CI.
- **First run** (`/welcome`): connect Google Calendar → approve or rename/recolour the suggested spaces
  → first talk. Shown once, when the vault and captures are empty; skippable. No Apple Notes.
- **Differences from the boards, on purpose:** no Meetings in the sidebar (they live in Captures); no
  live transcript on the web (written up after Done) and "keep this tab open" instead of "phone in your
  pocket"; the receipt has a "Saved, filed at the next run" state because filing runs twice a day; the
  meeting Recording tab has no player (audio stays on the phone until recordings have storage); "Next
  up" shows only within 30 minutes (the calendar window B7 reads); first run has no "found while
  reading" card and only rename/recolour (no merge/split); the note toolbar shows only while editing;
  the prep card shows notes that mention the call, not a "you said you'd raise" line (no such data).
- **Update (build 7, after B10):** the site owns navigation, including the centre "Hold to talk" mic,
  which calls the app's recorder through the bridge. The app's floating mic is gone, so there is one
  set of tabs. The app keeps the vault inside the system bars (react-native-safe-area-context): the
  status bar and gesture bar areas are #F6F5F2, with dark status-bar icons. Because the WebView no
  longer runs under the bars, its `env(safe-area-inset-*)` is 0 and the site's padding is never doubled.

### 2026-12-19 — B10.1 Readability and motion polish
Sahil on B10: "Looks pretty right", but Today and Captures were hard to read (section labels and text in
the same face and size). Colours unchanged.
- **One type scale:** page title (Space Grotesk 30/36) > card title (Grotesk 20/21) > section label
  (Inter 13 caps) > body (Inter 15–16, line length capped at 68ch) > meta (Inter 13–14, muted,
  tabular numbers). Every Today card now opens with a title line. Nothing is smaller than 13px.
- **Captures is a list you scan:** grouped Today / Yesterday / This week / month, time column with the
  type icon under it, one-line bold title (a shared video's title, a meeting without "Speaker 1:"), a
  two-line muted snippet, and the state in words with a coloured dot.
- **Motion:** every press scales to 0.97; the sheet and the active tab settle on a spring; cards and
  list groups come in staggered (under 0.25 s); ticks animate. Reduced motion turns all of it off,
  delays included.
- **Polish rules:** the page head sits on the cards' edge; shadows carry the ink's violet hue; the
  idea's quote mark hangs; focus rings stay visible on inputs; nothing scrolls sideways; full screens
  use svh/dvh. Links shared anywhere get Open Graph and Twitter tags and a 1200×630 preview picture
  (`app/opengraph-image.tsx`, also for `/join`), with absolute URLs from `APP_URL` or Railway's public
  domain.
- **The "recordings waiting to file" banner is native** (`mobile/src/Home.tsx`), so its fix (gone
  after File now, × dismisses) is the B2 session's.
- Before/after at 390 and 1440: `docs/b10.1/`.

### 2026-12-19 — B2-12 Capture sheet as a bottom sheet; banner that clears
From Sahil's build 7 feedback.
- **Bottom sheet:** the capture sheet is no longer a modal. It has two resting places: full, and a bar
  above the site's tabs showing the status, timer and latest words, with the vault usable underneath.
  Drag the bar to move between them: velocity-aware snapping, rubber-banding past either end, Android
  back minimises. Dragging never files or discards, and recording and transcript carry on. Only
  "Done, file it" files. Built with React Native's Animated + PanResponder (native driver), so no new
  native animation library.
- **Instant mic:** the app gives a haptic tap the moment the site's mic asks, and the sheet opens at
  once. Recording starts in parallel. Tapping the mic while a capture runs re-opens the sheet.
- **Banner:** "File now" ends with a brief "Filed N" that fades. A recording the server can never
  accept (nothing heard 422, invalid 400, too long 413) is set aside with the filed ones: still on the
  phone, never deleted. That stops it sitting in the banner for ever, which is what made × look broken.
  × now hides the whole banner until a new recording appears.
