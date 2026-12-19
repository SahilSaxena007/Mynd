# STATE.md — where Mynd stands

The 30-second version. Rewritten at the end of each session. `DECISIONS.md` is the full
history (140+ dated entries); this page is just the picture.

**Last updated:** 2026-12-19 (B10 UI rebuild on staging). Earlier: 2026-12-16. **Re-planned for a beta (P1–P12).** The GTM10 freeze is lifted: the watched
tester never happened, and the goal is now 100–300 beta users on Android and laptop. The plan is
`docs/beta-spec.md`; what waits is `docs/future-ideas.md`. Standing judgement from daily use is unchanged:
**Ask is good but hard to read; organisation is the weak half; the UI needs the redesign.**

**Live URL:** https://mynd-production-c3eb.up.railway.app — phone and laptop, any network, laptop
closed. Installable to the home screen. Railway redeploys on every push to `main`; builds run
`npm install` (E7); no migration runs on deploy.

---

## B2 — Android app (in progress, 2026-12-17)

`mobile/` is the Expo app (SDK 58): hold the mic → capture sheet (Thought / Meeting, live transcript,
type while it listens, Pause, "Done, file it"). A local native module records in an Android foreground
service, so recording continues with the screen off. Web side on staging: `lib/transcribe/` (Deepgram,
spend guard B2-4), `POST /api/capture/audio`, and the live relay (`server.ts`). Decisions B2-1…B2-7.
Checked here: offline `transcribe:check`, real Deepgram file transcription end to end against a local
Postgres, the relay against a stand-in provider (this sandbox cannot open WebSockets to Deepgram).
On 2026-12-18 a real upload to staging transcribed and filed (201), and the first installable APK
built on EAS: https://expo.dev/artifacts/eas/k0rURivJPujKHMJpjPcJYj73eY9GWVSAKDvr_l6GKo0.apk (build
aeefc9e4, points at staging). **Not yet checked:** the live relay against Deepgram on staging, and the phone itself. **The done-when
test is Sahil's:** a 30-minute recording with the screen locked on the OnePlus arrives whole.
Staging needs `DEEPGRAM_API_KEY`, `TRANSCRIBE_MAX_SECONDS_PER_CAPTURE=5400`,
`TRANSCRIBE_DAILY_SECONDS_CAP=14400`.
- Build 2, versionCode 2 (cd5de98d): fixes "No connection" on every upload (B2-8):
  https://expo.dev/artifacts/eas/wLs4EhNGvJ7uRfp8GD1KU3Yqo3ZD2dv3qSttvIdZXmE.apk
- Build 3, versionCode 3 (552fc12c): adds Sign in with Google (B2-9). It reuses the web Google client
  and the same redirect URI, so nothing changes in Google Cloud. To reach the old token field, hold the
  wordmark for 1.5 s. Sign out is on the home screen. Checked on staging: the start route sets the app
  challenge cookie, and exchange rejects bad input. Not yet checked: the full round trip on the phone.
- Build 4 (versionCode 4): share menu (B2-10). Build 5: a tap-safe return page after Google sign-in, which works on Sahil's phone.
- Build 6 (versionCode 6): one app. The web vault runs inside the native app, with native capture (B2-11).

## What works today

| Path | Status |
|---|---|
| **1. Capture** — dictate a thought, it saves | ✅ live, from anywhere |
| **2. Organise** — files each thought into the vault | ✅ live, **by itself**, 07:00 and 19:00 UTC |
| **3. View** — browse and edit the vault | ✅ live: folders → notes → a note, tappable checkboxes, Edit mode |
| **4. Ask** — ask questions of your notes | ✅ live, with citations and a question history |
| **5. Correct** — Quick Calls and rules | Implemented locally: file verbatim, dismiss, save a rule, turn it off |

Nothing needs a terminal any more. Dictate, and it files itself.

## Slices

Done: **1** schema · **2** capture · **3a**/**3a.1** split, proven lossless in code · **3b**/**3b.1**/
**3b.2** route and write · **deploy** · **4** the screens · **3c**/**3c.1** the cron · **5**/**5.1** Ask ·
**7** readable notes (B16) · **7.1** organiser stops fragmenting, to-do view (B20).

**Next: the beta, in `docs/beta-spec.md` order — B0 first** (confirm live models answer, Ask formatting,
OG8, CI). **Staging is live (P13):** https://mynd-staging.up.railway.app, deployed from the `staging`
branch, own database, no cron. On 2026-12-17 checks 1, 2, 4, 5 and 6 of `docs/staging.md` passed from
Claude's session; check 3 (each token rejected by the other site) and "not in production's Captures"
need the production token, so Sahil does those by hand. B0 on staging: OG8 done; Ask now reads as
short Markdown with numbered source chips and no cost; `ANSWER_MODEL` answers live. The organise models
(`ORGANIZE_MODEL`, route) were checked live by staging's first cron run (2026-12-18 07:04 UTC, below). Production is untouched: nothing
merges to `main` until Sahil's final walk-through.

**Final walk-through (Sahil, before anything reaches `main`):**
- Remove the empty "Garden" folder from the production vault — check it has no notes first. A staging
  seed reached production by mistake on 2026-12-17 (planning session reports Sahil saw it appear).
- Staging check 3: the production token does not unlock staging, and the staging token does not unlock
  production; the staging test capture is not in production's Captures.
- **B1, needs Sahil:** set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the staging app (redirect
  URI `https://mynd-staging.up.railway.app/api/auth/google/callback`), then sign in with Google on the
  phone and on the laptop: you land on an empty vault with seven starter folders (staging only
  gives the original vault to the account named in `OWNER_EMAIL`). Then capture something on one
  device and see it on the other, and sign out.
- **B1, production (at the walk-through):** take a production database backup; set `OWNER_EMAIL` to your
  Google address so your first sign-in takes over your existing vault; run `npm run db:migrate`
  against production (or a pre-deploy command); add the production redirect URI to the Google client
  (`https://mynd-production-c3eb.up.railway.app/api/auth/google/callback`); decide whether
  `SIGNUPS_OPEN` is on (default off: only you, plus whoever B9 lets in). The old access token keeps
  working for your vault, so the Android build doesn't break on the day.
- **Pre-launch: Google app verification.** The OAuth consent screen is in Testing mode: at most 100 test
  users, and stored refresh tokens expire after 7 days (B7's calendar needs them). Submit for
  verification before the beta opens.
- **B3, phone:** open Captures → "See where it went →" on the
  phone, and move one item somewhere else in two taps.
- **B4, phone:** edit a note on the phone (highlight a word, pick a writing style), open it on the
  laptop and check it looks the same; tap Copy and paste into a message and an email.
- **B5, phone:** record a real call in Meeting mode, name it from Today's card, check the summary,
  decisions and to-dos, and file it.
- **B6, phone, 9am:** open Mynd on the phone in the morning: does Today show something you'd forgotten?
- **B7, Google Cloud console (once):** switch on the **Google Calendar API** for the OAuth client's
  project (APIs & Services → Library → Google Calendar API → Enable), and add the
  `.../auth/calendar.events` scope to the consent screen. Without the API switched on, reading and
  booking answer "Google Calendar isn't switched on for this app yet."
- **B7, phone:** on staging, Today → "Book something in your calendar" → Connect Google Calendar (same
  Google account you sign in with). Then say or type "call with <someone> Thursday at 3", check the
  proposal, tap Approve, and see it in Google Calendar. Book something 20 minutes out and check Today
  shows "Before your … call" with any notes about them. Record a meeting during a calendar event and
  check its attendees are offered as names.
- **B8, phone:** on the phone, open the staging site in Chrome → menu → Install app (Add to Home
  screen). Then in YouTube, Share → Mynd staging: the screen says "Saved to Mynd" with the video's title
  and thumbnail. After the next cron run (07:00 or 19:00 UTC) it is filed, or waits in Quick Calls if
  Mynd isn't sure where; once filed, the note shows its thumbnail.
- **B8, Android app (B2 session):** add a share intent (`text/plain`) to the Expo app that sends the
  shared text to `POST /api/captures/link` as `{ "text": …, "device": "phone" }`, so the native app is
  in the Share menu too.
- **Decide where recordings live** (for "play the capture it came from"): a Railway volume, or a
  bucket (Cloudflare R2 / S3) with a key Claude can ask for. Until then notes show the capture's text.
- **B9 waitlist table, production:** run `npm run db:migrate` against production when B9 reaches `main`
  (or set the same pre-deploy command there). Until then a sign-up on production's `/join` fails.
  Staging is done: its Railway pre-deploy command runs `npm run db:migrate` on every deploy, and on
  2026-12-17 a sign-up on staging's `/join` returned 200 and showed the thank-you state.
- **B10, phone (inside the Android app):** the web tabs (Today · Spaces · mic · Captures · Ask) show
  at the bottom of the vault; the centre mic opens the app's own recorder, not the web one; the
  first-run steps (calendar → spaces → first talk) read well on the phone. Install build 7 (versionCode 7,
  https://expo.dev/artifacts/eas/hWygSqYaMMd8XAc99hBXkDCDC-t9wnQdOcsCGgPerqg.apk), which drops the app's
  floating mic: check there's one set of tabs, the centre mic opens the native recorder (Thought and
  Meeting), and the tabs sit just above the gesture bar.
- **B10, laptop:** hold Space (or click "Talk or type") on Today, allow the mic, talk, add a typed note,
  Done. Web recordings are written up by the transcription service, so staging needs its transcription
  key set (a 429 "can't write up recordings right now" means it isn't); the recording stays on screen.

**B10 (the UI rebuild) is on staging, 2026-12-19.** One web app built to the mock-ups (Look A, logo E):
phone under 768px gets Today · Spaces · Hold to talk · Captures · Ask tabs; laptop gets the sidebar
from the desktop board (Today, Captures, Ask, Spaces with colours and counts, next call). Capture is a
sheet over any screen (Space on the laptop), recording in the browser or handing to the app's recorder
inside the Android app. Receipt, meeting, note, Ask and first run (`/welcome`: calendar → spaces →
first talk) follow the boards; spaces can be renamed and recoloured (`PATCH /api/folders/{id}`).
Side-by-side shots against the boards: `docs/b10/compare-*.png`. Checked: every offline and database
check, spaces 4/4, a typed capture end to end and a (fake-mic) recording in a browser against a local
server.

**B1 (accounts) is on staging, 2026-12-17.** Sign in with Google, hashed 90-day sessions, sign-out, and
every vault query scoped to its owner (fail-closed; `owner-scope:check` in CI). New accounts get seven
starter folders; a per-user daily call cap; the cron organises each user separately. Staging migrated
itself on deploy: the original vault is now the legacy owner (`/api/me` on staging shows
`legacyOwner: true`). Verified: owner isolation on a real Postgres (CI `database` job and locally, 6/6),
two accounts over HTTP against a local server of the same commit (7/7: neither sees the other's
captures, folders or rules; foreign ids answer 404; sign-out ends one session only), the sign-in
screens and starter Vault in a browser. **Not checkable from Claude's session:** a session token on
staging itself. This session's network proxy supplies the staging token and drops the request's own
`Authorization` header, so every request from here reads as the original vault. Sahil's Google sign-in
on staging is the live check (below). Google sign-in answers 503 on staging until the two Google
variables are set. Staging now holds throwaway test accounts and a few "alpha/bravo/dbg secret"
test captures in the original vault (test data only).

**B3 (the receipt) is on staging, 2026-12-18.** Captures → "See where it went →" shows each item of a
filed capture and where it went; a wrong one moves in two taps, taking exactly its block out of the old
note. Checked: 11 receipt checks (on a real Postgres in CI), and the screen in a browser against a local
server. On staging it shows once the first organise run files something there (no cron on staging).

**B4 (notes you want to open) is on staging, 2026-12-18.** Formatting toolbar (heading, bold, italic,
underline, bullets, four highlights), five writing styles per note, Copy (formatted and plain), "In
short" only on long notes, and "Where this came from" / "Linked notes" at the bottom. Checked: 9 note
checks (on a real Postgres in CI) and in a browser: a style and highlight set on a phone-sized window
showed the same on a laptop-sized one, and Copy gave clean plain text plus formatted HTML. Recording
playback waits for a storage decision (below).

**B6 (Today) is on staging, 2026-12-18.** Today is now the home screen: to-dos due in the next two
days (read from their own words), one note from 2+ weeks ago brought back (Ideas first, same all
day), and what was filed since yesterday. Vault moved to `/vault`. Checked: 7 Today checks (on a real
Postgres in CI) and in a browser. The calendar line ("Before your 2pm call") arrived with B7.

**B5 (meetings) is on staging, 2026-12-18.** A meeting recorded on the phone waits (the organiser
leaves it alone) until you say who it was with and what it was about; then Mynd writes a summary,
decisions and to-dos (each kept only if its quote was really said), and you file it into a folder in
one tap. Names are only ever yours. Checked: 9 meeting checks (on a real Postgres in CI) and the whole
flow live on staging with the real model (see below). Calendar names arrived with B7.

**B7 (Google Calendar) is on staging, 2026-12-18.** Connect Google Calendar from Today → "Book
something": the same callback, bound to the signed-in account, refresh token stored sealed. "Call with
Priya Thursday at 3" becomes a proposal you can change, with at most one follow-up question; nothing
reaches the calendar until Approve, and two taps make one event. Today shows "Before your 2:30 call with
Priya" from half an hour before, with notes about them; meeting naming offers the event's attendees.
Checked: 16 calendar checks (on a real Postgres in CI, Google faked) and the screens in a browser
against a local server (connect request, cookie and scope; forged state refused; Approve held until a
time is set; a broken grant asks to reconnect). **Not checkable from here:** a real Google consent and
booking; that needs Sahil's phone and the Calendar API switched on (walk-through list).

**B8 (share a YouTube link) is on staging, 2026-12-18.** Install the web app from Chrome on Android and
Mynd is in YouTube's Share menu; the video is saved with its title, channel and thumbnail, and filed
whole like a thought (never split; its link is always kept). The same video shared twice saves once.
Checked: 9 share checks (on a real Postgres in CI, including a real organise run with the link kept
when the router drops it), the share screen in a browser against a local server, and live on staging
(2026-12-18): a shared youtu.be link came back with the video's real title and channel from YouTube, and
the same video shared again as a youtube.com link returned the same capture. That test capture (Rick
Astley, "Never Gonna Give You Up") waits in staging's original vault for the first organise run. The Expo app's own
share intent is for the B2 session (walk-through list).

**Staging organises on a cron, checked 2026-12-18.** Staging's cron service (07:00 and 19:00 UTC)
ran at 07:04 UTC: status ok, 9 captures, 2 items filed into a new note, 7 sent to Quick Calls as
unsure (the staging vault is nearly empty), $0.028. So the split and route models work live (closes
B0's pending item). The shared YouTube video went through as one item, title and link together, to a
Quick Call, and its receipt shows it.

**B9 (landing page + waitlist) is live on staging at `/join`**, sign-ups saving; production's table waits for `main`.
Slice 8 is replaced by B1: Sign in with Google (P6 settles GTM9).
Git: work on feature branches; a push to `main` deploys. CI runs the offline checks on every push.

**Risk to check first:** `ORGANIZE_MODEL` / `ANSWER_MODEL` and the prices in `lib/model/cost.ts` date
from September; if a model was retired, organise and Ask fail on the live site. Check the Railway logs
and the latest `organize_runs`.

## Turning outward (2026-09-28)

- `docs/first-five.md` — what must be true before five other people can use it, who they are, how much
  they get, and what is buildable of the instant-capture idea.
- `docs/design-system.md` — **superseded** (GTM10): the restyle was rejected; plain white is the baseline.
- Two blockers found in the code, not on the human's list: a new vault is seeded with *Sahil's* folders
  and the organiser cannot create more, and the cron only runs twice a day so a new user sees nothing
  happen for up to twelve hours (GTM8). Both are slice 8.
- Open fork before slice 8 code: how someone signs in (pasted per-user token vs magic link, GTM9).
- Assumptions recorded, overturnable in one line: the five are solo founders (GTM7), and the return
  mechanic is the Quick Calls ritual rather than a streak (GTM6).

## Last recorded live counts (2026-09-21; not refreshed during slice 6)

```
notes 11        journal 1 · tasks 1 · mynd 6 · work 1 · personal 2 · inbox 0
captures        16 filed · 6 waiting · 15 skipped
quick calls     12 open   <- slice 6 clears these
asks            6 asked, 4 answered
organise runs   5
spend           $0.473 across 98 model calls, all time
```

## What code guarantees (not the AI)

- **Nothing is lost.** Every part of a capture reaches some item; every item is filed or queued.
  Asserted, not hoped for.
- **Nothing is invented.** Split output is verbatim quotes; any number the organiser writes must be
  one you said; an answer with no valid citation becomes "not in your notes".
- **The vault is never half-written.** One transaction per organise run; a failure writes nothing.
- **Quick Calls resolve once.** A locked open row, verbatim append, provenance and status share
  one transaction. Dismissal records the choice without filing; the immutable capture remains (Q3).
- **Rules can be turned off without removal.** Only active rules reach the next routing input.
- **The organiser only appends to notes.** You may edit them by hand; it may not (UI2).
- **Your edits and the organiser's cannot clobber each other** — saves carry the note's exact
  last-read timestamp, checked under a row lock (UI3).
- **The organiser cannot create folders.** The capability does not exist on its path.
- **One user never reads or writes another's vault.** Every query in `lib/db/` takes its owner from
  the request's scope and refuses to run without one; CI fails on owner-table SQL without `owner_id`;
  the database refuses a note in another owner's folder (B1).
- **A move never loses words.** The item is written to its new place before exactly its block is taken
  out of the old note, in one transaction; if the old note no longer holds it unchanged, it is left alone (B3).
- **Nothing ever deletes a capture.** No DELETE statement anywhere in the repo.
- **Spending is capped** per call, per run and per day, and fails closed if a limit is missing.
- **Asking never writes to the vault** — one `asks` row and one `model_calls` row, nothing else.
- **The vault is never server-rendered.** The URL is public; screens fetch with the token (SEC3),
  verified against the live site.

Still on the AI's honour: not inventing *words* when writing note text. Slice 9's grader measures it.

## Known issues

- One line ("Two prompts instead of one in the organizer") sits in the wrong note. Fixable by hand in
  Edit mode; Ask correctly quotes it because it is genuinely there (O3).
- The last recorded 12 open Quick Calls were left untouched during implementation; clear them
  after deploying and manually checking slice 6. Folder creation from Quick Calls stays deferred (Q5).
- Shopping list has accumulated duplicates across captures ("Dual Switch Mouse listed twice") — the
  O5 repetition problem, now visible in real data.
- Organiser quality is still tuned against 7 test captures. Daily use is the fix (B7).

## Commands

```
npm run organize -- --dry                 plan the filing, write nothing (a few cents)
npm run organize -- --apply <run file>    write exactly that reviewed plan ($0)
npm run organize:cron                     the unattended run (what Railway calls)
npm run route:preview -- --ids <ids> --no-notes    replay captures, never writes
npm run vault:print                       see the vault from the terminal
npm run captures:skip -- <ids>            ignore captures (deletes nothing)
npm run folders:describe -- <slug> "…"    change how a folder behaves
npm run split:check · organize:check · ask:check    free, no AI
npm run quick-calls:check                 nine offline cases, no AI or live database
```

Every command that can spend money reports what it cost.

## How we work

Planning and decisions happen in the Claude Code terminal; **Codex writes the feature code** from a
written slice spec in `docs/`. Nothing lives in chat — read `AGENTS.md`, `ARCHITECTURE.md`,
`docs/DECISIONS.md` and the current slice spec and you are current.

A slice is not done when its automated checks pass; it is done when the manual scenarios pass on the
real device (PR2). Anything that could expose the vault is checked against the live site (B12).
Commands handed to the human are PowerShell, never bash (PR4).
