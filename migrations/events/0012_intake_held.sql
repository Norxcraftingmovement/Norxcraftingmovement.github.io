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
