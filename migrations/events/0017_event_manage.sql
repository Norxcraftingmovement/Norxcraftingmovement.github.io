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
