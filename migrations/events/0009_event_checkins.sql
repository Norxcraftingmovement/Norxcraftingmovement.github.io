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
