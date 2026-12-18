CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL,
  kind text NOT NULL DEFAULT 'text',
  captured_at timestamptz NOT NULL,
  device text,
  status text NOT NULL DEFAULT 'pending',
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  color text,
  parent_id uuid REFERENCES folders(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id uuid NOT NULL REFERENCES folders(id),
  title text NOT NULL,
  summary text,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS note_sources (
  note_id uuid NOT NULL REFERENCES notes(id),
  capture_id uuid NOT NULL REFERENCES captures(id),
  PRIMARY KEY (note_id, capture_id)
);

CREATE TABLE IF NOT EXISTS rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  instruction text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS captures_status_idx ON captures (status);
CREATE INDEX IF NOT EXISTS notes_folder_id_idx ON notes (folder_id);
CREATE INDEX IF NOT EXISTS note_sources_capture_id_idx ON note_sources (capture_id);

CREATE TABLE IF NOT EXISTS model_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job text NOT NULL,
  model text NOT NULL,
  input_tokens integer NOT NULL,
  output_tokens integer NOT NULL,
  cached_tokens integer NOT NULL DEFAULT 0,
  est_cost_usd numeric(10,6) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS model_calls_created_at_idx ON model_calls (created_at);
ALTER TABLE model_calls ADD COLUMN IF NOT EXISTS thinking_tokens integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS quick_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  capture_id uuid NOT NULL REFERENCES captures(id),
  topic text NOT NULL,
  item_text text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]',
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS quick_calls_status_idx ON quick_calls (status);
ALTER TABLE quick_calls ADD COLUMN IF NOT EXISTS subject text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS organize_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger text NOT NULL,
  status text NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  captures_processed integer NOT NULL DEFAULT 0,
  items_filed integer NOT NULL DEFAULT 0,
  items_queued integer NOT NULL DEFAULT 0,
  notes_created integer NOT NULL DEFAULT 0,
  notes_appended integer NOT NULL DEFAULT 0,
  cost_usd numeric(10,6) NOT NULL DEFAULT 0,
  failed_capture_id uuid REFERENCES captures(id),
  error text
);
CREATE INDEX IF NOT EXISTS organize_runs_finished_at_idx ON organize_runs (finished_at DESC);
ALTER TABLE organize_runs ADD COLUMN IF NOT EXISTS content_fallbacks integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS asks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL,
  answer text NOT NULL,
  answered boolean NOT NULL,
  citations jsonb NOT NULL DEFAULT '[]',
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd numeric(10,6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS asks_created_at_idx ON asks (created_at DESC);

-- B1: accounts. Every user-owned row carries owner_id; existing rows belong to the legacy owner
-- (the single-token vault), created once. Idempotent: safe to run on every deploy.
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub text UNIQUE,
  email text,
  name text,
  legacy_owner boolean NOT NULL DEFAULT false,
  test_user boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_one_legacy_owner ON users (legacy_owner) WHERE legacy_owner;
INSERT INTO users (legacy_owner) SELECT true WHERE NOT EXISTS (SELECT 1 FROM users WHERE legacy_owner);

-- Sessions are never deleted (no DELETE anywhere): signing out sets revoked_at.
CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);

DO $$
DECLARE
  owned text[] := ARRAY['captures', 'folders', 'notes', 'rules', 'quick_calls', 'organize_runs', 'asks', 'model_calls'];
  t text;
  legacy uuid;
BEGIN
  SELECT id INTO legacy FROM users WHERE legacy_owner;
  FOREACH t IN ARRAY owned LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users(id)', t);
    EXECUTE format('UPDATE %I SET owner_id = $1 WHERE owner_id IS NULL', t) USING legacy;
    EXECUTE format('ALTER TABLE %I ALTER COLUMN owner_id SET NOT NULL', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (owner_id)', t || '_owner_id_idx', t);
  END LOOP;
END $$;

-- Folder slugs are unique per owner, not globally.
ALTER TABLE folders DROP CONSTRAINT IF EXISTS folders_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS folders_owner_slug_key ON folders (owner_id, slug);

-- A note can only sit in a folder of the same owner, enforced by the database too.
CREATE UNIQUE INDEX IF NOT EXISTS folders_id_owner_key ON folders (id, owner_id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notes_folder_same_owner'
    AND conrelid = 'notes'::regclass) THEN
    ALTER TABLE notes ADD CONSTRAINT notes_folder_same_owner
      FOREIGN KEY (folder_id, owner_id) REFERENCES folders (id, owner_id);
  END IF;
END $$;

-- B9: the public waitlist. Not part of any vault and owned by no user: it exists before accounts do.
-- Emails are stored trimmed and lower-cased (the CHECK makes the database refuse anything else), so the
-- unique index makes a repeat sign-up a no-op whatever its case.
CREATE TABLE IF NOT EXISTS waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  source text CHECK (source IS NULL OR source ~ '^[a-z0-9-]{1,32}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_key ON waitlist (email);

-- B2: every transcription (a recorded file, or a live stream) is one row. A live row is written with
-- its whole allowance reserved up front and lowered to what was used when it ends, so a crash can
-- only over-count. The daily cap in lib/transcribe/guard.ts reads this table.
CREATE TABLE IF NOT EXISTS transcribe_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  model text NOT NULL,
  audio_seconds numeric(10,2) NOT NULL,
  est_cost_usd numeric(10,6) NOT NULL DEFAULT 0,
  finished boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transcribe_calls_created_at_idx ON transcribe_calls (created_at);
ALTER TABLE transcribe_calls ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users(id);

-- B3: the receipt. One row per item a capture was split into, written in the organise run's own
-- transaction: where it went (a note and section) or that it waits as a Quick Call. `written` is the
-- exact block the organiser put in the note, so a move can take out precisely that and nothing else.
-- Captures filed before B3 have no rows; their receipt falls back to note_sources.
CREATE TABLE IF NOT EXISTS capture_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  capture_id uuid NOT NULL REFERENCES captures(id),
  position integer NOT NULL CHECK (position >= 1),
  item_text text NOT NULL,
  note_id uuid REFERENCES notes(id),
  section text NOT NULL DEFAULT '',
  written text,
  quick_call_id uuid REFERENCES quick_calls(id),
  moved_from_note_id uuid REFERENCES notes(id),
  moved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (capture_id, position),
  CHECK ((note_id IS NULL) = (written IS NULL)),
  CHECK (note_id IS NOT NULL OR quick_call_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS capture_items_owner_id_idx ON capture_items (owner_id);
CREATE INDEX IF NOT EXISTS capture_items_quick_call_id_idx ON capture_items (quick_call_id);

-- B4: each note's writing style (lib/note-styles.ts). One setting per note, so it looks the same on
-- every device. Changing it does not touch updated_at, so it never conflicts with an open edit.
ALTER TABLE notes ADD COLUMN IF NOT EXISTS style text NOT NULL DEFAULT 'clean';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notes_style_known' AND conrelid = 'notes'::regclass) THEN
    ALTER TABLE notes ADD CONSTRAINT notes_style_known
      CHECK (style IN ('clean', 'classic', 'display', 'typewriter', 'handwritten'));
  END IF;
END $$;

-- B5: meetings. A meeting is a capture of kind 'meeting' (B2's meeting mode). The capture is never
-- changed: speaker names live here, only ever as the person typed or tapped them (never guessed), and
-- are shown over the "Speaker N" turns. The organiser leaves meetings alone; once named and summarised,
-- the person files one into a folder of their choice (lib/db/meetings.ts), which marks the capture filed.
CREATE TABLE IF NOT EXISTS meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  capture_id uuid NOT NULL UNIQUE REFERENCES captures(id),
  title text NOT NULL DEFAULT '' CHECK (length(title) <= 120),
  speakers jsonb NOT NULL DEFAULT '{}',
  summary text,
  decisions jsonb NOT NULL DEFAULT '[]',
  todos jsonb NOT NULL DEFAULT '[]',
  note_id uuid REFERENCES notes(id),
  named_at timestamptz,
  summarized_at timestamptz,
  filed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS meetings_owner_id_idx ON meetings (owner_id);
CREATE INDEX IF NOT EXISTS captures_kind_idx ON captures (kind) WHERE kind = 'meeting';
-- Meetings recorded before B5 were stored as kind 'text'; the ones not yet filed become meetings.
UPDATE captures SET kind = 'meeting'
  WHERE kind = 'text' AND status = 'pending' AND body LIKE 'Meeting recording' || E'\n' || '%';

-- B7: Google Calendar. Asked for separately from sign-in, by an account already signed in.
-- oauth_requests binds a consent round-trip to the account that started it (single use, 10 minutes).
CREATE TABLE IF NOT EXISTS oauth_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  state_hash text NOT NULL UNIQUE,
  purpose text NOT NULL CHECK (purpose IN ('calendar')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oauth_requests_owner_id_idx ON oauth_requests (owner_id);

-- The refresh token is stored only encrypted (AES-256-GCM, lib/calendar/crypto.ts). Disconnecting
-- sets revoked_at; a newer connection supersedes an older one. Nothing is deleted.
CREATE TABLE IF NOT EXISTS calendar_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  google_email text NOT NULL,
  refresh_token_enc text NOT NULL,
  scope text NOT NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS calendar_connections_one_live ON calendar_connections (owner_id) WHERE revoked_at IS NULL;

-- "Book a call with Priya Thursday" becomes a proposal. The calendar is written only by approving one.
CREATE TABLE IF NOT EXISTS calendar_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id),
  request text NOT NULL CHECK (length(request) <= 2000),
  answer text CHECK (answer IS NULL OR length(answer) <= 1000),
  title text NOT NULL DEFAULT '',
  -- Local wall-clock start in time_zone ('YYYY-MM-DDTHH:MM'); Google is given both, so no offset maths.
  start_local text CHECK (start_local IS NULL OR start_local ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$'),
  duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 720),
  time_zone text NOT NULL,
  attendees jsonb NOT NULL DEFAULT '[]',
  send_invites boolean NOT NULL DEFAULT false,
  question text,
  -- 'approving' holds the proposal while Google is written, so two taps never make two events.
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approving', 'approved', 'dismissed')),
  google_event_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS calendar_proposals_owner_id_idx ON calendar_proposals (owner_id);
