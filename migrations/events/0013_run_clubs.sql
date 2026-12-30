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
