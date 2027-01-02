-- [Claude] 30 Dec 2026. Schema for the TEST database norx-events-staging only (never norx-events).
-- = migrations/events/*.sql in order, without 0007 (that one copies real MOVE KIDS data). Paste once in the D1 console.

-- 0001_move_kids.sql
CREATE TABLE move_kids_registrations (
  request_key TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

-- 0002_move_kids_roster.sql
-- Read-only roster for authorized D1 dashboard users. Never expose via a public API.
CREATE VIEW IF NOT EXISTS move_kids_roster AS
SELECT
  reference,
  created_at,
  json_extract(payload, '$.fullName') AS full_name,
  json_extract(payload, '$.nickname') AS nickname,
  json_extract(payload, '$.age') AS age,
  json_extract(payload, '$.phone') AS phone,
  json_extract(payload, '$.emergencyName') AS emergency_name,
  json_extract(payload, '$.emergencyPhone') AS emergency_phone,
  json_extract(payload, '$.emergencyRelationship') AS emergency_relationship,
  json_extract(payload, '$.experience') AS experience,
  json_extract(payload, '$.mediaConsent') AS media_consent
FROM move_kids_registrations;

-- 0003_move_kids_checkins.sql
-- Additive only; existing registration payloads are untouched.
CREATE TABLE IF NOT EXISTS move_kids_checkins (
  reference TEXT PRIMARY KEY REFERENCES move_kids_registrations(reference),
  checked_in_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

-- 0004_move_kids_registration_control.sql
-- Owner controls registration from the dashboard; default is closed.
CREATE TABLE IF NOT EXISTS event_registration_control (
  slug TEXT PRIMARY KEY,
  registration_open INTEGER NOT NULL DEFAULT 0 CHECK (registration_open IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
INSERT INTO event_registration_control (slug, registration_open)
VALUES ('move-kids-2026', 0) ON CONFLICT(slug) DO NOTHING;

-- 0006_events_core.sql
-- NORX event system, round 1 (additive only). Central tables for every event after MOVE KIDS.
-- MOVE KIDS tables (0001–0004) are untouched; its live sign-up keeps using move_kids_registrations.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 60),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  registration_open INTEGER NOT NULL DEFAULT 0 CHECK (registration_open IN (0,1)),
  starts_at TEXT NOT NULL,
  content TEXT NOT NULL CHECK (json_valid(content)),
  poster_key TEXT,
  capacity INTEGER CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 5000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS events_status_start ON events(status, starts_at);
CREATE TABLE IF NOT EXISTS event_registrations (
  request_key TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  reference TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web','copy-move-kids')),
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS event_registrations_event ON event_registrations(event_id, created_at);

-- 0008_events_cover.sql
-- NORX event system, round 1 (additive only). A second picture for the homepage card ("รูปหน้าแรก"),
-- separate from the poster on the event page. Empty = the homepage uses the poster.
ALTER TABLE events ADD COLUMN cover_key TEXT;

-- 0009_event_checkins.sql
-- NORX event system, check-in (additive only; nothing existing is changed or removed). Needs its own approval before it is applied.
-- Arrival ticks for online sign-ups of any event in `events` (event_registrations). One row per sign-up reference.
-- MOVE KIDS 2026 keeps its own move_kids_checkins table and older page; nothing here touches it.
CREATE TABLE IF NOT EXISTS event_checkins (
  reference TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  checked_in_at TEXT,
  gift_at TEXT,
  -- who made the arrival tick: 'desk' (staff at the table) or 'self' (the person checked in themselves)
  checked_in_via TEXT CHECK (checked_in_via IS NULL OR checked_in_via IN ('desk','self')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX IF NOT EXISTS event_checkins_event ON event_checkins(event_id);
-- People registered at the venue on the day. Kept apart from online sign-ups so web sign-up numbers stay true.
CREATE TABLE IF NOT EXISTS event_walkins (
  reference TEXT PRIMARY KEY CHECK (reference GLOB 'WK-[0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F]'),
  event_id INTEGER NOT NULL REFERENCES events(id),
  full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120),
  nickname TEXT NOT NULL DEFAULT '' CHECK (length(nickname) <= 60),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checked_in_at TEXT,
  gift_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX IF NOT EXISTS event_walkins_event ON event_walkins(event_id, created_at);

-- 0010_place_hidden.sql
-- NORX place library: places แมน hides from meetup pages in /admin/places/ (18 Dec 2026).
-- The places themselves live in src/places-library.mjs; this table only keeps the hide switch.
-- Until this table exists, every place counts as shown and the hide button says the table is not ready.
CREATE TABLE IF NOT EXISTS place_hidden (
  place_id   TEXT PRIMARY KEY CHECK (length(place_id) BETWEEN 1 AND 60),
  hidden_at  TEXT NOT NULL,
  hidden_by  TEXT NOT NULL
);

-- 0011_places_added.sql
-- NORX place library, places แมน adds himself in /admin/places/add/ (25 Dec 2026: "โอเคเลยนะ" on the mockup).
-- He pastes a Google Maps link and picks the kind; the pin (and the name, when the link carries it) is read from
-- the link, free, with no Maps API. These join src/places-library.mjs on every meetup page within 15 km.
-- Until this table exists, the add button says the table is not ready and nothing else changes.
CREATE TABLE IF NOT EXISTS places_added (
  id        TEXT PRIMARY KEY CHECK (id GLOB 'a-*' AND length(id) BETWEEN 3 AND 40),
  kind      TEXT NOT NULL CHECK (kind IN ('stay','food','cafe')),
  name      TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  point     TEXT NOT NULL CHECK (length(point) BETWEEN 3 AND 40),
  map_url   TEXT NOT NULL CHECK (length(map_url) BETWEEN 10 AND 500),
  note      TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 160),
  norx      INTEGER NOT NULL DEFAULT 0 CHECK (norx IN (0,1)),
  added_at  TEXT NOT NULL,
  added_by  TEXT NOT NULL
);

-- 0012_intake_held.sql
-- [Claude] 30 Dec 2026 (review P2): intake items held because two first-hand pages disagree (CONFLICT) are kept here so
-- the owner can look at them in the review inbox. One row per item and reason; never published from here.
CREATE TABLE IF NOT EXISTS intake_held (
  kind TEXT NOT NULL,
  candidate_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  title TEXT,
  date TEXT,
  item TEXT NOT NULL CHECK (json_valid(item)),
  fingerprint TEXT NOT NULL,
  receipt TEXT,
  received_at TEXT NOT NULL,
  dismissed_at TEXT,
  PRIMARY KEY (kind, candidate_id, reason)
);

-- 0013_run_clubs.sql
-- [Claude] 30 Dec 2026: Run Clubs directory (แมน approved the /events/clubs/ mockups, 16:22 and 16:24).
-- One row per Chiang Rai club, typed in by the owner in /admin. Nothing here is pulled from club pages.
CREATE TABLE IF NOT EXISTS run_clubs (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  visible INTEGER NOT NULL DEFAULT 0 CHECK (visible IN (0, 1)),
  logo_key TEXT,
  sort_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS run_clubs_visible ON run_clubs (visible, sort_name);

-- 0014_journal.sql
-- [Claude] 1 Jan 2027. Journal articles (แมน "ผ่าน" the Journal mockup, 1 Jan 2027). Drafts come from the writer by the
-- intake or the owner's file import; an article shows on the website only after the owner presses "แสดงบนเว็บ".
-- status: draft (waiting) | returned (owner asked the writer to fix) | published | hidden (taken off) | rejected (not used)
CREATE TABLE IF NOT EXISTS journal_articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft','returned','published','hidden','rejected')),
  article TEXT NOT NULL,
  cover TEXT,
  feedback TEXT,
  receipt TEXT,
  received_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS journal_articles_status ON journal_articles(status, published_at);

-- 0015_journal_ideas.sql
-- [Claude] 1 Jan 2027. Article ideas the owner types in /admin (แมน "ผ่าน" the ideas mockup, 1 Jan 2027 09:53; his words:
-- "อยากให้จบที่หลังบ้านได้ไหม เช่นผมพิมพ์ ... ในหลังบ้านแล้วส่งเข้า claude เลย"). The writer reads waiting ideas and writes them
-- before any topic of its own. An idea's state comes from the article that names it (article.ideaId); nothing here
-- reaches the website.
CREATE TABLE IF NOT EXISTS journal_ideas (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  note TEXT,
  link TEXT,
  kind TEXT,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT
);
CREATE INDEX IF NOT EXISTS journal_ideas_created ON journal_ideas(created_at);

-- 0016_routes.sql
-- [Claude] 2 Jan 2027: Routes pages (/routes/). แมน chose to edit route facts in /admin ("ทำหน้าแก้ในหลังบ้าน", 10:31),
-- with host clubs and places per area (10:32, "ทำรอบนี้เลย" 10:34). Distances, heights and maps come from the GPX
-- files in the site code, never from here. A route or area with no row shows the values แมน approved on 2 Jan 2027.
CREATE TABLE IF NOT EXISTS route_info (
  slug TEXT PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_valid(data)),
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS route_areas (
  area TEXT PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_valid(data)),
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

-- 0017_event_manage.sql
-- [Claude] 2 Jan 2027: private management link for a run sent in from the public form (Poster Studio handover from ลูน่า,
-- design approved by แมน 2 Jan 2027). The person who sent a run gets one secret link, no account. Only a SHA-256 of the
-- secret is stored here, never the secret itself. A link works for one run only, ends 30 days after the run's day,
-- and is revoked when NORX issues a new one (lost link). The public link of a run stays /events/c/<slug>/ as before.
CREATE TABLE IF NOT EXISTS event_manage_links (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS event_manage_links_event ON event_manage_links(event_id);
-- At most one working link per run, whatever happens at the same moment (Luna review 2 Jan 2027, item 3). Issuing a link
-- revokes the old one and inserts the new one in one batch; this index makes a second working link impossible anyway.
-- expires_at is the end the link had when it was issued; the server goes by the run's current date (30 days after it).
CREATE UNIQUE INDEX IF NOT EXISTS event_manage_links_one_active ON event_manage_links(event_id) WHERE revoked_at IS NULL;
-- One row per send from the form (a random key the browser makes once per run), so a retry after a lost answer
-- never makes a second draft. event_id is NULL while the first send is still being saved. link_hash is the hash of the
-- link that send last handed out: a retry may replace only that link, so it can never undo a new link NORX gave later.
CREATE TABLE IF NOT EXISTS event_submit_keys (
  key_hash TEXT PRIMARY KEY CHECK (length(key_hash) = 64),
  event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  link_hash TEXT CHECK (link_hash IS NULL OR length(link_hash) = 64)
);
