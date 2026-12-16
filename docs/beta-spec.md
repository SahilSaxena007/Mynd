# docs/beta-spec.md — Mynd beta: the memory layer after capture

Written 2026-12-16 after the re-plan with Sahil (DECISIONS P1–P12). **This replaces the GTM10 freeze
and re-cuts slice 8.** The goal is a beta that 100–300 people use, on Android and on a laptop. Mock-ups
for every screen named here: the "Mynd interview mock-ups" canvas (phone, desktop, flow, logo pages).

**The promise:** say it once, and it comes back to you when it matters. Capture is not the product; what
happens after capture is.

**Who it is for first:** creators who turn ideas into posts, videos and episodes. They capture
constantly and lose most of it.

---

## In the beta

| # | What | Done when |
|---|---|---|
| B0 | **Fix what is there.** Confirm the configured models still answer on the live app; Ask renders as formatted text with each citation next to the sentence it supports and no cost shown; number words verify their digits (OG8); offline checks run on every push (CI). | Ask on the live site reads like a short note; CI green |
| B1 | **Sign in with Google.** Per-user vault, every `lib/db/` query scoped to its owner (the S8-1 rules all still hold). The same sign-in asks for calendar access, later and separately. | Two Google accounts see only their own notes, checked against the live site |
| B2 | **Android app, capture first.** Hold the mic button: a sheet opens with a Thought / Meeting switch, a live transcript, and a box to type into while it listens. Recording keeps going with the screen off and the phone in a pocket. "Done, file it" sends it in. | A 30-minute meeting recorded with the screen locked on Sahil's OnePlus arrives whole |
| B3 | **The receipt.** After filing: "You said 3 things. Here's where each one went", one chip per item, "Every word you said is kept", and "Something went to the wrong place". | Every item of a capture appears; a wrong one can be moved in two taps |
| B4 | **Notes you want to open.** Headings, bold, italic, underline, bullet lists, a few highlight colours, and five writing styles (Clean, Classic, Bold display, Typewriter, Handwritten). A Copy button at the top. "In short" summary only on long notes. At the bottom: the capture it came from (playable) and linked meetings and notes. | A note edited on the phone looks the same on the laptop and pastes cleanly elsewhere |
| B5 | **Meetings.** Speaker 1 / Speaker 2 named from the calendar event's attendees with one tap; no calendar event → "Who was it with, and what was it about?". Summary, transcript, recording. To-dos and decisions filed from the call. | Sahil's real call filed with the right names |
| B6 | **Today.** "Before your 2pm call with Dan", to-dos due, one idea brought back from weeks ago, "filed since yesterday". This is the home screen. | Opening the app at 9am shows something Sahil had forgotten |
| B7 | **Google Calendar.** Read: meeting prep 30 minutes before. Write: "book a call with Priya Thursday" becomes a proposed event to approve. Follow-up questions (who, email, send invite, time) only when they were not said. | Spoken request → approved event in Google Calendar, at most one follow-up |
| B8 | **Share a YouTube link into Mynd.** From YouTube's Share menu on Android. Saved with title and thumbnail, filed like a thought. | A shared video lands in the right space with its thumbnail |
| B9 | **Landing page and waitlist.** One page, one line, the phone mock-ups, an email box. | Sign-ups land in the database |

The laptop is the same web app, with the sidebar (Today, Meetings, Ask, spaces with colours and counts,
"Next up").

## Not in the beta (see `docs/future-ideas.md`)

Apple Notes import · Instagram/TikTok links and screenshots · the Claude / ChatGPT connector · iPhone
and Sign in with Apple · double-press to capture · a meeting bot · voice fingerprints · payments.

## What code still guarantees

Everything in STATE.md "What code guarantees" carries over. New:
- **The original never changes.** A note's text can be edited freely; the capture and recording it came
  from are immutable and always linked.
- **The calendar is never written without an approval tap.** The model proposes; code writes only an
  approved proposal.
- **Speaker names come from the user or the calendar,** never guessed by the model.
- **One user's data never reaches another's** — every query takes the owner (S8-1).

## Order

B0 → B1 → a one-day spike for B2 (Expo app, Android foreground-service recording, live transcript) →
B2 → B3 → B4 → B6 → B5 → B7 → B8. B9 goes up as soon as B2 works, so the waitlist fills while the rest
is built.

## Open, to settle before the code that needs it

- **Transcription provider** for live transcript plus speaker separation (B2, B5). Goes behind a
  `lib/transcribe/` wrapper with the same spend guard as `lib/model/`. Compare two on Sahil's own
  recordings before picking.
- **How rich text is stored** (B4). Default: notes stay Markdown, with underline and highlight as a
  small allowed set of marks and the writing style as one setting per note, so the organiser and Ask
  keep reading plain text.

## Beta, people and money

- **Distribution.** Android: an installable build first, then Google Play testing (new developer
  accounts need a closed test with a minimum number of testers for two weeks before going public; check
  the current number). Laptop: the web app. No iPhone until there is an iPhone to test on.
- **Finding people.** The 128-person outreach list, then building in public as the product, not as a
  face: short screen recordings of the app filing a real voice note. Invite in batches of about 20.
- **Price.** Free in the beta. Around week 4, ask each active user whether they would pay £5–8 a month,
  and what for.
