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
-- One row per send from the form (a random key the browser makes once per run), so a retry after a lost answer
-- never makes a second draft. event_id is NULL while the first send is still being saved.
CREATE TABLE IF NOT EXISTS event_submit_keys (
  key_hash TEXT PRIMARY KEY CHECK (length(key_hash) = 64),
  event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
