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
